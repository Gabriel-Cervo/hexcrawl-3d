# Hexcrawl 3D — Mapa Interativo Low-Poly para RPG de Mesa

Mapa hexagonal 3D interativo na web desenvolvido para mesas de RPG, combinando **Three.js / React Three Fiber**, modelos low-poly do **KayKit Medieval Hexagon Pack**, **relevo real** gerado a partir de dados topográficos abertos e sincronização multiplayer em tempo real via **Supabase Realtime** (sem login para jogadores e com proteção anti-spoiler no servidor).

Idealizado originalmente para a campanha *França Medieval (Vosges do Norte, Século XIII)*, mas arquitetado para ser **100% agnóstico de sistema** e reutilizável em qualquer cenário ou campanha.

---

## Prints do funcionamento

### Visão do Mestre — Dark Mode (*Floresta & Tinta Escura*)
O Mestre enxerga o tabuleiro completo em relevo real, nuvens translúcidas indicando o que está oculto para a mesa, o peão móvel do grupo e o painel lateral com controle de Fog of War em 1 clique, edição de texto e troca/rotação de peças 3D.

![Visão do Mestre — Dark Mode](./docs/screenshots/gm-dark-mode.png)

### Visão do Mestre — Light Mode (*Cartografia Clara*)
Alternador Claro/Escuro disponível no topo direito para Mestre e Jogadores (salvo individualmente por navegador).

![Visão do Mestre — Light Mode](./docs/screenshots/gm-light-mode.png)

### Visão dos Jogadores — Fog of War 3D ao vivo
Os jogadores acessam um link aberto sem login, giram a câmera 3D livremente e recebem apenas o que já foi revelado: hexágonos ocultos ficam encobertos por nuvens low-poly, rumores mostram um marcador `?`, e clicar em um local descoberto abre o card minimalista com distância, altitude e descrição.

![Visão dos Jogadores — Fog of War 3D](./docs/screenshots/player-fog-of-war.png)

### Experiência responsiva no celular (`390×844`)
Cada jogador pode acompanhar o mapa no próprio celular durante a sessão, com controles adaptados para toque.

<p align="center">
  <img src="./docs/screenshots/player-mobile.png" alt="Visão dos Jogadores no Mobile" width="320" />
</p>

---

## Principais recursos

- **4 estados progressivos de Fog of War:**
  1. **Oculto:** coberto por nuvens low-poly 3D; nenhum dado secreto trafega para a tela dos jogadores.
  2. **Rumor (`?`):** revela uma silhueta sombreada com boato e título alternativo.
  3. **Terreno:** dissipa as nuvens com animação e mostra relevo real e natureza (florestas, colinas, rios, lagos), mantendo segredos/POIs escondidos.
  4. **Populado:** exibe a miniatura 3D do local (castelo, ruínas, serraria, pomar etc.) e o card público clicável.
- **3 presets de atmosfera:** *Sol* (vibrante), *Yule* (inverno com flocos suaves de neve em 3D e luz baixa) e *Crepúsculo* (entardecer nebuloso).
- **2 temas de interface alternáveis:** *Cartografia Clara* (pedra, tinta escura e lacre) e *Floresta & Tinta Escura* (verde-carvão, marfim e bronze).
- **Zero login, dois links por mapa:**
  - **Link dos Jogadores (`/m/<slug>`):** visualização limpa, sem spoilers.
  - **Link Secreto do Mestre (`/m/<slug>?gm=<chave>`):** edição completa, controle de Fog, peão do grupo, botão **Revelar vizinhos** e prévia da visão de jogador.
- **Relevo real reutilizável:** script Node/TypeScript que baixa elevação real via **AWS Mapzen Terrarium DEM** (fallback **Open-Meteo**) + hidrografia via **OpenStreetMap** para qualquer coordenada do planeta, gerando um `.json` importável no app.
- **Preset inicial dos Vosges do Norte:** diorama compacto de raio `4` (`61` hexágonos, `3 km/hex`, altitudes reais de `196 m` a `524 m` ao redor do *Château de Fleckenstein*), centrado no *Castelo de Valgris* e arredores.

---

## Stack técnica

- **Frontend 3D:** React 18, TypeScript, Vite, Three.js, `@react-three/fiber`, `@react-three/drei`, Tailwind CSS, Lucide Icons
- **Assets 3D:** KayKit Medieval Hexagon Pack 1.0 (`.gltf`, licença CC0)
- **Sync & Persistência:** Supabase (Postgres + Realtime + RPC anti-spoiler) com fallback local automático (`localStorage` + `BroadcastChannel`)
- **Topografia:** `tsx` + `pngjs` decodificando AWS Mapzen Terrarium Tiles + Overpass API (OSM)
- **Testes:** Vitest (matemática hexagonal, sanitização anti-spoiler e integridade física dos assets `.gltf`/`.bin`/`.png`)

---

## Como rodar localmente

### Pré-requisitos
- Node.js `20+` e `npm`

### Passos

```bash
git clone https://github.com/Gabriel-Cervo/hexcrawl-3d.git
cd hexcrawl-3d
npm install
npm run dev
```

Abra `http://localhost:5173`.

Mesmo **sem configurar o Supabase**, o projeto já funciona em **Modo Local**:
1. A URL raiz abre na **Visão do Mestre**.
2. Clique em **Links** no canto superior direito e abra o **Link dos Jogadores** em outra aba lado a lado.
3. Ao mudar o Fog of War, revelar vizinhos, mover o peão ou trocar a atmosfera na aba do Mestre, a aba dos Jogadores atualiza ao vivo via `BroadcastChannel`.

### Testes e build

```bash
npm test       # executa a suíte Vitest (matemática, anti-spoiler e integridade do catálogo)
npm run build  # valida TypeScript (tsc --noEmit) e gera o bundle de produção em dist/
```

---

## Como ativar o Multiplayer Online (Supabase + Vercel gratuitos)

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. Abra o **SQL Editor** do Supabase, cole e execute todo o conteúdo de [`supabase/schema.sql`](./supabase/schema.sql).
   - O script cria a tabela privada `hex_maps` (bloqueada para leitura anônima via RLS), a tabela pública sanitizada `hex_maps_public` (com **Supabase Realtime** ativo) e as RPCs `create_hex_map`, `get_gm_map` e `upsert_hex_map` validadas pela chave secreta do Mestre.
3. Copie `.env.example` para `.env` e preencha suas credenciais (em *Project Settings → API*):

```env
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=SUA-ANON-KEY-AQUI
```

4. Reinicie `npm run dev` ou faça deploy na **Vercel** configurando essas duas variáveis de ambiente (`vercel.json` já inclui o rewrite SPA para rotas `/m/<slug>`).
5. Abra o app, clique em **Links → Publicar online**, guarde o **Link Secreto do Mestre** (ex.: na sua nota de campanha no Obsidian) e envie o **Link dos Jogadores** para a mesa.

---

## Como gerar relevo real de outras regiões (reuso em novas campanhas)

O script [`scripts/generate-region.ts`](./scripts/generate-region.ts) gera o `.json` de qualquer lugar do planeta usando dados abertos gratuitos (sem API key):

```bash
npm run generate:region -- \
  --lat 48.6980 \
  --lon 7.3160 \
  --radius 4 \
  --scale-km 3 \
  --slug saverne \
  --title "Passagem de Saverne" \
  --subtitle "França Medieval · Século XIII" \
  --atmosphere sunny \
  --out public/maps/saverne.json
```

Depois, no modo Mestre, clique em **Mapas → Importar JSON** e selecione o arquivo gerado.

| Flag | Padrão | Descrição |
|---|---|---|
| `--lat` / `--lon` | `49.0445` / `7.772` | Coordenadas do hexágono central `(0, 0)` |
| `--radius` | `4` | Raio em anéis (`3` = 37 hex, `4` = 61 hex, `5` = 91 hex, `6` = 127 hex) |
| `--scale-km` | `3` | Distância em km entre centros de hexágonos vizinhos |
| `--slug` | `nova-regiao` | Identificador da URL (`/m/<slug>`) |
| `--title` / `--subtitle` | — | Título e subtítulo exibidos no cabeçalho |
| `--atmosphere` | `sunny` | `sunny`, `yule` ou `twilight` |
| `--out` | `public/maps/<slug>.json` | Caminho de saída do arquivo JSON |

Para regenerar o preset padrão dos Vosges:

```bash
npm run generate:vosges
```

---

## Como adicionar novas peças 3D (`.gltf` / `.glb`)

Os modelos ficam em `public/models/kaykit/` e são catalogados em [`src/data/catalog.ts`](./src/data/catalog.ts):

1. Adicione os arquivos `.glb` ou `.gltf` em `public/models/<seu-pack>/`.
2. Registre os novos itens em `BASE_TILES`, `TERRAIN_FEATURES` ou `POI_MODELS` em `src/data/catalog.ts`.
3. Eles passam a aparecer automaticamente nos seletores da aba **Peças 3D** do painel do Mestre.

---

## Estrutura do projeto

```text
hexcrawl-3d/
├── docs/screenshots/          # Prints do app usados neste README
├── public/
│   ├── maps/vosges.json       # Mapa gerado dos Vosges (pronto para reuso/importação)
│   └── models/kaykit/         # KayKit Medieval Hexagon Pack (glTF, CC0)
├── scripts/
│   └── generate-region.ts     # Gerador de mapas por coordenadas reais (Terrarium + OSM)
├── supabase/
│   └── schema.sql             # Tabelas, RLS, Realtime e RPCs anti-spoiler
└── src/
    ├── __tests__/             # Suíte Vitest
    ├── components/
    │   ├── Scene3D/           # Cena R3F, HexCell3D, FogCloud, PartyToken, Atmosphere
    │   └── UI/                # TopBar, HexCard, GmDrawer, ShareModal, MapManagerModal
    ├── data/                  # Catálogo KayKit e preset embutido dos Vosges
    ├── lib/                   # Matemática hexagonal, sanitização anti-spoiler e storage/sync
    └── types/                 # Tipos TypeScript do modelo de mapa
```

---

## Créditos

- **KayKit Medieval Hexagon Pack 1.0** por Kay Lousberg (Licença CC0 — veja [`public/models/kaykit/License.txt`](./public/models/kaykit/License.txt)).
- Elevação topográfica via **AWS Terrain Tiles (Mapzen / Copernicus DEM / SRTM)** e **Open-Meteo Elevation API**.
- Dados hidrográficos via **OpenStreetMap (Overpass API)**.
