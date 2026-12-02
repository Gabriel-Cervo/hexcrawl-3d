import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import defaultVosgesMap from '../data/vosges-map.json';
import { sanitizeMapForPlayers } from './sanitize';
import type { HexMapData, SyncMode } from '../types/map';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!)
  : null;

const LOCAL_STORAGE_PREFIX = 'hexcrawl3d:map:';
const LOCAL_SECRET_PREFIX = 'hexcrawl3d:secret:';
const CHANNEL_NAME = 'hexcrawl-3d-local-sync';

export function getSyncMode(): SyncMode {
  return isSupabaseConfigured ? 'supabase' : 'local';
}

export function getDefaultVosgesMap(): HexMapData {
  return structuredClone(defaultVosgesMap as unknown as HexMapData);
}

function generateLocalSecret(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getOrCreateLocalGmSecret(slug: string): string {
  const key = `${LOCAL_SECRET_PREFIX}${slug}`;
  let existing = localStorage.getItem(key);
  if (!existing) {
    existing = slug === 'vosges' ? 'valgris-mestre' : generateLocalSecret();
    localStorage.setItem(key, existing);
  }
  return existing;
}

function readLocalMap(slug: string): HexMapData | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${slug}`);
    if (!raw) return null;
    return JSON.parse(raw) as HexMapData;
  } catch {
    return null;
  }
}

function writeLocalMap(slug: string, data: HexMapData): void {
  localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${slug}`, JSON.stringify(data));
  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.postMessage({ type: 'map-updated', slug, data });
    ch.close();
  }
}

export interface LoadMapResult {
  map: HexMapData;
  isGm: boolean;
  gmSecret: string | null;
  mode: SyncMode;
  notice?: string;
}

export async function loadMap(slug: string, gmSecretParam: string | null): Promise<LoadMapResult> {
  if (supabase) {
    if (gmSecretParam) {
      const { data, error } = await supabase.rpc('get_gm_map', {
        p_slug: slug,
        p_gm_secret: gmSecretParam,
      });
      if (!error && data) {
        return {
          map: data as HexMapData,
          isGm: true,
          gmSecret: gmSecretParam,
          mode: 'supabase',
        };
      }
    }

    const { data: pubRow, error: pubError } = await supabase
      .from('hex_maps_public')
      .select('data')
      .eq('slug', slug)
      .maybeSingle();

    if (!pubError && pubRow?.data) {
      return {
        map: pubRow.data as HexMapData,
        isGm: false,
        gmSecret: null,
        mode: 'supabase',
        notice: gmSecretParam
          ? 'Chave de Mestre inválida para este mapa; aberto em modo Jogador.'
          : undefined,
      };
    }

    // Se o mapa não existe ainda no Supabase e é o default 'vosges', carrega o preset local como preview
    if (slug === 'vosges') {
      const localSecret = getOrCreateLocalGmSecret('vosges');
      const preset = readLocalMap('vosges') ?? getDefaultVosgesMap();
      const isGm = !gmSecretParam || gmSecretParam === localSecret;
      return {
        map: isGm ? preset : sanitizeMapForPlayers(preset),
        isGm,
        gmSecret: isGm ? localSecret : null,
        mode: 'local',
        notice:
          'Mapa "vosges" ainda não publicado na nuvem. Clique em "Compartilhar" para publicar no Supabase.',
      };
    }

    throw new Error(`Mapa "${slug}" não encontrado.`);
  }

  // Modo Local (sem Supabase configurado)
  const stored = readLocalMap(slug);
  const map = stored ?? (slug === 'vosges' ? getDefaultVosgesMap() : null);

  if (!map) {
    throw new Error(`Mapa local "${slug}" não encontrado neste navegador.`);
  }

  if (!stored) {
    writeLocalMap(slug, map);
  }

  const localSecret = getOrCreateLocalGmSecret(slug);
  // Se URL tem ?view=player, abre como jogador; se tem ?gm=..., valida; se é a raiz sem params no modo local, abre como Mestre para facilitar o primeiro uso!
  const urlParams = new URLSearchParams(window.location.search);
  const forcedPlayer = urlParams.get('view') === 'player';
  const isGm = !forcedPlayer && (!gmSecretParam || gmSecretParam === localSecret);

  return {
    map: isGm ? map : sanitizeMapForPlayers(map),
    isGm,
    gmSecret: isGm ? localSecret : null,
    mode: 'local',
  };
}

export async function saveMap(
  slug: string,
  gmSecret: string | null,
  data: HexMapData,
  mode: SyncMode
): Promise<void> {
  if (mode === 'supabase' && supabase && gmSecret) {
    const { error } = await supabase.rpc('upsert_hex_map', {
      p_slug: slug,
      p_gm_secret: gmSecret,
      p_data: data,
    });
    if (error) throw error;
    return;
  }

  writeLocalMap(slug, data);
}

export async function publishOrCreateMap(
  desiredSlug: string,
  data: HexMapData
): Promise<{ slug: string; gmSecret: string; mode: SyncMode }> {
  if (supabase) {
    const { data: rows, error } = await supabase.rpc('create_hex_map', {
      p_slug: desiredSlug,
      p_data: data,
    });
    if (error) throw error;
    const row = Array.isArray(rows) ? rows[0] : rows;
    return {
      slug: row.slug as string,
      gmSecret: row.gm_secret as string,
      mode: 'supabase',
    };
  }

  const cleanSlug =
    desiredSlug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '') || `mapa-${Date.now().toString(36)}`;
  const secret = getOrCreateLocalGmSecret(cleanSlug);
  writeLocalMap(cleanSlug, { ...data, slug: cleanSlug });
  return {
    slug: cleanSlug,
    gmSecret: secret,
    mode: 'local',
  };
}

export function subscribeToMapUpdates(
  slug: string,
  isGm: boolean,
  mode: SyncMode,
  onUpdate: (nextMap: HexMapData) => void
): () => void {
  if (mode === 'supabase' && supabase && !isGm) {
    const channel = supabase
      .channel(`hex-map-${slug}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'hex_maps_public',
          filter: `slug=eq.${slug}`,
        },
        (payload) => {
          const row = payload.new as { data?: HexMapData } | null;
          if (row?.data) {
            onUpdate(row.data);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }

  // Modo Local: BroadcastChannel sincroniza abas do navegador ao vivo!
  if (typeof BroadcastChannel === 'undefined') {
    return () => {};
  }

  const ch = new BroadcastChannel(CHANNEL_NAME);
  ch.onmessage = (event) => {
    const msg = event.data as { type?: string; slug?: string; data?: HexMapData };
    if (msg?.type === 'map-updated' && msg.slug === slug && msg.data) {
      onUpdate(isGm ? msg.data : sanitizeMapForPlayers(msg.data));
    }
  };
  return () => ch.close();
}

export function buildMapLinks(slug: string, gmSecret: string | null, mode: SyncMode) {
  const origin = window.location.origin;
  const playerUrl =
    mode === 'supabase'
      ? `${origin}/m/${slug}`
      : `${origin}/m/${slug}?view=player`;
  const gmUrl = gmSecret ? `${origin}/m/${slug}?gm=${gmSecret}` : `${origin}/m/${slug}`;
  return { playerUrl, gmUrl };
}
