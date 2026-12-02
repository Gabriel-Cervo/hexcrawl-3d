-- ============================================================================
-- Hexcrawl 3D — Schema Supabase (Multiplayer em Tempo Real + Anti-Spoiler)
-- Cole este arquivo inteiro no SQL Editor do seu projeto Supabase e execute.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Tabela privada com o estado COMPLETO do mapa (acessível apenas via RPC com gm_secret)
create table if not exists public.hex_maps (
  slug text primary key,
  gm_secret text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Tabela pública espelhada com a versão SANITIZADA (sem spoilers de hexes ocultos)
--    Os jogadores lêem daqui e escutam mudanças em tempo real via Supabase Realtime.
create table if not exists public.hex_maps_public (
  slug text primary key references public.hex_maps(slug) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.hex_maps enable row level security;
alter table public.hex_maps_public enable row level security;

-- Nenhuma policy SELECT em hex_maps: leitura direta bloqueada para clientes anônimos.
-- Apenas leitura pública liberada em hex_maps_public (dados já sanitizados).
drop policy if exists "Public read sanitized maps" on public.hex_maps_public;
create policy "Public read sanitized maps"
  on public.hex_maps_public
  for select
  to anon, authenticated
  using (true);

-- Habilita Realtime na tabela pública para sincronizar fog/peão instantaneamente
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'hex_maps_public'
  ) then
    alter publication supabase_realtime add table public.hex_maps_public;
  end if;
end $$;

-- 3. Função que sanitiza um HexMapData antes de expor para jogadores
create or replace function public.sanitize_hex_map(raw_data jsonb)
returns jsonb
language sql
immutable
as $$
  select jsonb_set(
    raw_data,
    '{hexes}',
    coalesce(
      (
        select jsonb_agg(
          case (h->>'visibility')
            when 'hidden' then jsonb_build_object(
              'q', (h->'q'),
              'r', (h->'r'),
              'elevationMeters', 0,
              'heightLevel', 1,
              'baseTile', 'grass',
              'baseRotation', 0,
              'terrainFeature', null,
              'terrainRotation', 0,
              'poiModel', null,
              'poiRotation', 0,
              'visibility', 'hidden',
              'title', '',
              'description', ''
            )
            when 'rumored' then jsonb_build_object(
              'q', (h->'q'),
              'r', (h->'r'),
              'elevationMeters', (h->'elevationMeters'),
              'heightLevel', (h->'heightLevel'),
              'baseTile', (h->'baseTile'),
              'baseRotation', (h->'baseRotation'),
              'terrainFeature', (h->'terrainFeature'),
              'terrainRotation', (h->'terrainRotation'),
              'poiModel', null,
              'poiRotation', 0,
              'visibility', 'rumored',
              'title', coalesce(nullif(h->>'rumorTitle', ''), 'Local Desconhecido'),
              'description', coalesce(nullif(h->>'rumorDescription', ''), 'Rumores apontam que há algo nesta região.'),
              'rumorTitle', coalesce(h->>'rumorTitle', ''),
              'rumorDescription', coalesce(h->>'rumorDescription', '')
            )
            when 'terrain' then jsonb_build_object(
              'q', (h->'q'),
              'r', (h->'r'),
              'elevationMeters', (h->'elevationMeters'),
              'heightLevel', (h->'heightLevel'),
              'baseTile', (h->'baseTile'),
              'baseRotation', (h->'baseRotation'),
              'terrainFeature', (h->'terrainFeature'),
              'terrainRotation', (h->'terrainRotation'),
              'poiModel', null,
              'poiRotation', 0,
              'visibility', 'terrain',
              'title', '',
              'description', ''
            )
            else h
          end
        )
        from jsonb_array_elements(raw_data->'hexes') as h
      ),
      '[]'::jsonb
    )
  );
$$;

-- 4. RPC: Criar novo mapa online (gera gm_secret e retorna os dois códigos)
create or replace function public.create_hex_map(
  p_slug text,
  p_data jsonb
)
returns table(slug text, gm_secret text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_slug text;
  v_secret text;
begin
  v_clean_slug := lower(regexp_replace(trim(p_slug), '[^a-z0-9-]+', '-', 'g'));
  if v_clean_slug = '' then
    v_clean_slug := 'mapa-' || encode(gen_random_bytes(3), 'hex');
  end if;

  if exists (select 1 from public.hex_maps m where m.slug = v_clean_slug) then
    v_clean_slug := v_clean_slug || '-' || encode(gen_random_bytes(2), 'hex');
  end if;

  v_secret := encode(gen_random_bytes(12), 'hex');

  insert into public.hex_maps (slug, gm_secret, data)
  values (v_clean_slug, v_secret, jsonb_set(p_data, '{slug}', to_jsonb(v_clean_slug)));

  insert into public.hex_maps_public (slug, data)
  values (v_clean_slug, public.sanitize_hex_map(jsonb_set(p_data, '{slug}', to_jsonb(v_clean_slug))));

  return query select v_clean_slug, v_secret;
end;
$$;

-- 5. RPC: Ler mapa completo como Mestre (exige gm_secret válido)
create or replace function public.get_gm_map(
  p_slug text,
  p_gm_secret text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_data jsonb;
begin
  select m.data into v_data
  from public.hex_maps m
  where m.slug = p_slug and m.gm_secret = p_gm_secret;

  if v_data is null then
    raise exception 'Chave de Mestre inválida ou mapa não encontrado';
  end if;

  return v_data;
end;
$$;

-- 6. RPC: Salvar alterações do Mestre e publicar versão sanitizada em tempo real
create or replace function public.upsert_hex_map(
  p_slug text,
  p_gm_secret text,
  p_data jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.hex_maps
  set data = p_data, updated_at = now()
  where slug = p_slug and gm_secret = p_gm_secret;

  if not found then
    raise exception 'Chave de Mestre inválida ou mapa não encontrado';
  end if;

  insert into public.hex_maps_public (slug, data, updated_at)
  values (p_slug, public.sanitize_hex_map(p_data), now())
  on conflict (slug) do update
  set data = excluded.data, updated_at = excluded.updated_at;

  return true;
end;
$$;

grant execute on function public.create_hex_map(text, jsonb) to anon, authenticated;
grant execute on function public.get_gm_map(text, text) to anon, authenticated;
grant execute on function public.upsert_hex_map(text, text, jsonb) to anon, authenticated;
