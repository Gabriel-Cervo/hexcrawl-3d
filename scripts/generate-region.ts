/**
 * Gerador reutilizável de mapas hexagonais 3D a partir de relevo real.
 *
 * Fontes gratuitas e sem API key:
 * - Elevação: AWS Mapzen Terrarium Tiles (Copernicus DEM / SRTM) com fallback Open-Meteo Elevation API
 * - Hidrografia / Florestas (opcional): OpenStreetMap Overpass API
 *
 * Uso:
 *   npm run generate:vosges
 *   npm run generate:region -- --lat 48.8566 --lon 2.3522 --radius 4 --scale-km 3 --slug paris --title "Ilha de França" --subtitle "Século XIII" --out public/maps/paris.json
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';
import { generateHexDisk, hexKey, hexToLatLon } from '../src/lib/hexMath';
import type { AtmospherePreset, HexMapData, HexTile } from '../src/types/map';

interface CliOptions {
  preset?: string;
  lat: number;
  lon: number;
  radius: number;
  scaleKm: number;
  slug: string;
  title: string;
  subtitle: string;
  regionName: string;
  atmosphere: AtmospherePreset;
  outPath: string;
  alsoWriteDefaultSrc: boolean;
}

function parseArgs(): CliOptions {
  const args = process.argv.slice(2);
  const map = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith('--')) {
        map.set(key, next);
        i++;
      } else {
        map.set(key, 'true');
      }
    }
  }

  const preset = map.get('preset');
  if (preset === 'vosges') {
    return {
      preset: 'vosges',
      // Château de Fleckenstein — Vosges do Norte (sudoeste de Wissembourg / Wissembach)
      lat: 49.0445,
      lon: 7.772,
      radius: 4,
      scaleKm: 3,
      slug: 'vosges',
      title: 'Vosges do Norte — Arredores de Valgris',
      subtitle: 'França Medieval · Século XIII',
      regionName: 'Vosges do Norte (Fleckenstein / Alsácia)',
      atmosphere: 'yule',
      outPath: 'public/maps/vosges.json',
      alsoWriteDefaultSrc: true,
    };
  }

  const lat = Number(map.get('lat') ?? 49.0445);
  const lon = Number(map.get('lon') ?? 7.772);
  const radius = Number(map.get('radius') ?? 4);
  const scaleKm = Number(map.get('scale-km') ?? 3);
  const slug = map.get('slug') ?? 'nova-regiao';
  const title = map.get('title') ?? 'Nova Região';
  const subtitle = map.get('subtitle') ?? 'Campanha de RPG';
  const regionName = map.get('region-name') ?? title;
  const atmosphere = (map.get('atmosphere') as AtmospherePreset) ?? 'sunny';
  const outPath = map.get('out') ?? `public/maps/${slug}.json`;

  return {
    preset,
    lat,
    lon,
    radius,
    scaleKm,
    slug,
    title,
    subtitle,
    regionName,
    atmosphere,
    outPath,
    alsoWriteDefaultSrc: false,
  };
}

// ---------- AWS Mapzen Terrarium Tile Decoder ----------

function latLonToTilePixel(lat: number, lon: number, zoom: number) {
  const n = 2 ** zoom;
  const latRad = (lat * Math.PI) / 180;
  const xFloat = ((lon + 180) / 360) * n;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const pixelX = Math.min(255, Math.max(0, Math.floor((xFloat - tileX) * 256)));
  const pixelY = Math.min(255, Math.max(0, Math.floor((yFloat - tileY) * 256)));

  return { tileX, tileY, pixelX, pixelY };
}

const tileCache = new Map<string, PNG>();

async function fetchTerrariumTile(z: number, x: number, y: number): Promise<PNG> {
  const key = `${z}/${x}/${y}`;
  const cached = tileCache.get(key);
  if (cached) return cached;

  const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Falha ao baixar tile Terrarium ${key}: HTTP ${res.status}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const png = PNG.sync.read(Buffer.from(arrayBuffer));
  tileCache.set(key, png);
  return png;
}

function sampleTerrariumElevation(png: PNG, px: number, py: number): number {
  // Amostra média de uma pequena janela 3x3 para suavizar ruído pontual
  let sum = 0;
  let count = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = Math.min(png.width - 1, Math.max(0, px + dx));
      const y = Math.min(png.height - 1, Math.max(0, py + dy));
      const idx = (y * png.width + x) << 2;
      const r = png.data[idx];
      const g = png.data[idx + 1];
      const b = png.data[idx + 2];
      const meters = r * 256 + g + b / 256 - 32768;
      sum += meters;
      count++;
    }
  }
  return Math.round(sum / count);
}

async function fetchElevationsTerrarium(
  points: Array<{ lat: number; lon: number }>
): Promise<{ elevations: number[]; source: string }> {
  const zoom = 11;
  const elevations: number[] = [];
  for (const pt of points) {
    const { tileX, tileY, pixelX, pixelY } = latLonToTilePixel(pt.lat, pt.lon, zoom);
    const png = await fetchTerrariumTile(zoom, tileX, tileY);
    elevations.push(sampleTerrariumElevation(png, pixelX, pixelY));
  }
  return {
    elevations,
    source: 'AWS Mapzen Terrarium DEM (zoom 11)',
  };
}

async function fetchElevationsOpenMeteo(
  points: Array<{ lat: number; lon: number }>
): Promise<{ elevations: number[]; source: string }> {
  const elevations: number[] = [];
  // Open-Meteo aceita lotes de até 100 coordenadas
  for (let i = 0; i < points.length; i += 80) {
    const slice = points.slice(i, i + 80);
    const lats = slice.map((p) => p.lat.toFixed(5)).join(',');
    const lons = slice.map((p) => p.lon.toFixed(5)).join(',');
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    const json = (await res.json()) as { elevation: number[] };
    elevations.push(...json.elevation.map((v) => Math.round(v)));
  }
  return {
    elevations,
    source: 'Open-Meteo Copernicus DEM 90m',
  };
}

// ---------- OpenStreetMap Overpass (rios/lagos reais) ----------

interface WaterPoint {
  lat: number;
  lon: number;
  kind: 'lake' | 'river';
}

async function fetchOsmWaterFeatures(
  minLat: number,
  minLon: number,
  maxLat: number,
  maxLon: number
): Promise<WaterPoint[]> {
  const query = `
    [out:json][timeout:10];
    (
      way["natural"="water"](${minLat},${minLon},${maxLat},${maxLon});
      way["waterway"~"river|stream"](${minLat},${minLon},${maxLat},${maxLon});
    );
    out center 250;
  `;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: `data=${encodeURIComponent(query)}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      elements?: Array<{
        center?: { lat: number; lon: number };
        tags?: { natural?: string; waterway?: string };
      }>;
    };
    const pts: WaterPoint[] = [];
    for (const el of data.elements ?? []) {
      if (!el.center) continue;
      pts.push({
        lat: el.center.lat,
        lon: el.center.lon,
        kind: el.tags?.natural === 'water' ? 'lake' : 'river',
      });
    }
    return pts;
  } catch {
    return [];
  }
}

function approxKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * 111.32;
  const dLon = (lon2 - lon1) * 111.32 * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

// Determinístico para variação visual natural das árvores/colinas
function seededHash(q: number, r: number): number {
  const n = Math.sin(q * 127.1 + r * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function classifyTerrain(
  q: number,
  r: number,
  heightLevel: number,
  hasLake: boolean,
  hasRiver: boolean
): Pick<HexTile, 'baseTile' | 'baseRotation' | 'terrainFeature' | 'terrainRotation'> {
  const h = seededHash(q, r);
  const rot = Math.floor(h * 6) % 6;
  const rot2 = Math.floor(((h * 17) % 1) * 6) % 6;

  if (hasLake && heightLevel <= 1) {
    return {
      baseTile: 'water',
      baseRotation: rot,
      terrainFeature: h > 0.5 ? 'waterplant_a' : null,
      terrainRotation: rot2,
    };
  }

  if (hasRiver && heightLevel <= 2) {
    const riverChoices = ['river_a', 'river_a_curvy', 'river_b', 'river_c'];
    return {
      baseTile: riverChoices[Math.floor(h * riverChoices.length)],
      baseRotation: rot,
      terrainFeature: h > 0.45 ? 'trees_a_small' : null,
      terrainRotation: rot2,
    };
  }

  if (heightLevel >= 5) {
    const peaks = ['mountain_a_trees', 'mountain_b_trees', 'mountain_c_trees'];
    return {
      baseTile: 'grass',
      baseRotation: rot,
      terrainFeature: peaks[Math.floor(h * peaks.length)],
      terrainRotation: rot2,
    };
  }

  if (heightLevel === 4) {
    const hills = ['hills_a_trees', 'hills_b_trees', 'hills_c_trees', 'mountain_a_trees'];
    return {
      baseTile: 'grass',
      baseRotation: rot,
      terrainFeature: hills[Math.floor(h * hills.length)],
      terrainRotation: rot2,
    };
  }

  if (heightLevel === 3) {
    const woodedHills = ['hills_a_trees', 'hills_b_trees', 'trees_a_large', 'trees_b_large'];
    return {
      baseTile: 'grass',
      baseRotation: rot,
      terrainFeature: woodedHills[Math.floor(h * woodedHills.length)],
      terrainRotation: rot2,
    };
  }

  if (heightLevel === 2) {
    const forests = ['trees_a_large', 'trees_b_medium', 'trees_a_medium', 'hills_c_trees'];
    return {
      baseTile: 'grass',
      baseRotation: rot,
      terrainFeature: forests[Math.floor(h * forests.length)],
      terrainRotation: rot2,
    };
  }

  // Vales baixos (0..1) — sempre com alguma decoração sutil (regra do KayKit Usage Guide: sem hexes vazios/lisos)
  const valleys = [
    'trees_b_small',
    'trees_a_small',
    'trees_b_medium',
    'hill_single_a',
    'hill_single_b',
    'hill_single_c',
    'rock_a',
    'rock_b',
  ];
  return {
    baseTile: 'grass',
    baseRotation: rot,
    terrainFeature: valleys[Math.floor(h * valleys.length)],
    terrainRotation: rot2,
  };
}

const AXIAL_DIRECTIONS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, -1],
  [-1, 1],
];

/**
 * Passagem de World Design (KayKit Usage Guide págs. 6 e 9):
 * - Suaviza degraus de altura >= 2 entre hexágonos adjacentes usando colinas `hills_*`
 *   como padding visual na base da subida.
 * - Garante que nenhum hex de grama sem POI fique completamente vazio/liso.
 */
function applyWorldDesignPass(hexes: HexTile[]): void {
  const byKey = new Map(hexes.map((h) => [hexKey(h.q, h.r), h]));

  for (const hex of hexes) {
    // Não sobrescreve POIs, água, estradas ou montanhas já definidas
    if (hex.poiModel || hex.baseTile !== 'grass') continue;

    let maxUpStep = 0;
    for (const [dq, dr] of AXIAL_DIRECTIONS) {
      const nb = byKey.get(hexKey(hex.q + dq, hex.r + dr));
      if (nb && nb.heightLevel - hex.heightLevel > maxUpStep) {
        maxUpStep = nb.heightLevel - hex.heightLevel;
      }
    }

    const h = seededHash(hex.q + 11, hex.r - 7);
    const rot = Math.floor(h * 6) % 6;

    if (maxUpStep >= 2) {
      // Padding visual com colinas (com e sem pinheiros) junto a degraus altos
      const hillPadding = [
        'hills_a_trees',
        'hills_b_trees',
        'hills_c_trees',
        'hills_a',
        'hills_b',
        'hills_c',
      ];
      hex.terrainFeature = hillPadding[Math.floor(h * hillPadding.length)];
      hex.terrainRotation = rot;
    } else if (!hex.terrainFeature) {
      const subtleDecor = ['hill_single_a', 'hill_single_b', 'trees_a_small', 'trees_b_small', 'rock_a'];
      hex.terrainFeature = subtleDecor[Math.floor(h * subtleDecor.length)];
      hex.terrainRotation = rot;
    }
  }
}

// ---------- Preset canônico: Arredores do Castelo de Valgris (Vosges / Yule) ----------

function applyVosgesCampaignPOIs(hexes: HexTile[]): void {
  const byKey = new Map(hexes.map((h) => [hexKey(h.q, h.r), h]));

  const patch = (q: number, r: number, updates: Partial<HexTile>) => {
    const target = byKey.get(hexKey(q, r));
    if (!target) return;
    Object.assign(target, updates);
  };

  // Estrada medieval orgânica ligando Valgris (0,0) -> (0,1) -> Bosque do Gautier (-1,1) e Trilha da Caçada (-1,2)
  // Convenção de rotações do KayKit (pág. 3 do Usage Guide):
  //   road_m rot=2 -> sai para SE (0,1)
  //   road_g rot=0 -> 3 saídas adjacentes: NW (0,0), W (-1,1), SW (-1,2)
  //   road_m rot=3 -> sai para E (0,1)
  //   road_m rot=4 -> sai para NE (0,1)
  patch(0, 1, {
    baseTile: 'road_g',
    baseRotation: 0,
    terrainFeature: 'trees_a_small',
    visibility: 'terrain',
  });

  // 1. Centro (0, 0) — Castelo de Valgris (base do grupo, revelado)
  patch(0, 0, {
    baseTile: 'road_m',
    baseRotation: 2,
    terrainFeature: null,
    poiModel: 'castle_red',
    poiRotation: 0,
    poiScale: 0.74,
    heightLevel: Math.max(3, byKey.get('0,0')?.heightLevel ?? 3),
    visibility: 'populated',
    title: 'Castelo de Valgris',
    description:
      'Refúgio de arenito vermelho-acinzentado no alto da colina dos Vosges. Cozinha arrumada, Salão em recuperação e a Torre Pequena da Biblioteca Infinita.',
  });

  // 2. Sudoeste (-1, 1) — Bosque do Gautier (já conhecido pelo grupo, conectado pela estrada!)
  patch(-1, 1, {
    baseTile: 'road_m',
    baseRotation: 3,
    terrainFeature: 'trees_a_small',
    poiModel: 'lumbermill_yellow',
    poiRotation: 1,
    poiScale: 0.86,
    visibility: 'populated',
    title: 'Bosque do Gautier',
    description:
      'Clareira de carvoaria entre faias e pinheiros abaixo do castelo. Escambo de lenha, carvão, cogumelos secos, fitas vermelhas e boatos das estradas com Gautier.',
  });

  // 3. Atrás / Norte (1, -2) — Cachoeira e Lago
  patch(1, -2, {
    baseTile: 'water',
    baseRotation: 0,
    terrainFeature: 'waterplant_a',
    poiModel: 'mine_blue',
    poiRotation: 0,
    poiScale: 0.82,
    heightLevel: Math.min(1, byKey.get('1,-2')?.heightLevel ?? 1),
    visibility: 'hidden',
    title: 'Cachoeira e Lago',
    description:
      'Lago gelado cercado de cipós flexíveis, salgueiros e cogumelos úmidos aos pés de uma queda d’água dos Vosges. Água do solstício, pesca no gelo e uma passagem oculta na rocha.',
    rumorTitle: 'Águas ao Norte?',
    rumorDescription: 'O som constante de água caindo ecoa pelos vales ao norte do castelo.',
  });

  // Riacho em curva fechada abraçando o lago (0,-2) e a Cachoeira (1,-2) ao norte sem ponta solta
  patch(0, -1, {
    baseTile: 'river_c',
    baseRotation: 5,
    terrainFeature: 'trees_a_small',
    visibility: 'hidden',
  });

  patch(0, -2, {
    baseTile: 'water',
    baseRotation: 2,
    terrainFeature: 'waterlily_a',
    heightLevel: Math.min(1, byKey.get('0,-2')?.heightLevel ?? 1),
    visibility: 'hidden',
  });

  // 4. Oeste (-2, 0) — Bosque do Visco
  patch(-2, 0, {
    baseTile: 'grass',
    baseRotation: 3,
    terrainFeature: 'trees_b_large',
    poiModel: 'pagan_grove',
    poiRotation: 2,
    poiScale: 1.05,
    visibility: 'hidden',
    title: 'Bosque do Visco',
    description:
      'Mata antiga de carvalhos e pinheiros carregados de visco, azevinho, musgos, pinhas e cipós. No centro, um grande tronco partido por raio marca o bosque.',
    rumorTitle: 'Mata Fechada a Oeste?',
    rumorDescription: 'Lenhadores evitam cortar árvores nas colinas antigas a oeste do castelo.',
  });

  // 5. Leste (2, 0) — Pomar Velho e Colmeias
  patch(2, 0, {
    baseTile: 'grass',
    baseRotation: 1,
    terrainFeature: 'trees_b_small',
    poiModel: 'home_a_yellow',
    poiRotation: 4,
    poiScale: 0.88,
    visibility: 'hidden',
    title: 'Pomar Velho e Colmeias',
    description:
      'Antigo pomar de macieiras, nogueiras e colmeias de palha ainda de pé. Fonte de mel de inverno, cera de abelha, maçãs tardias e nozes.',
    rumorTitle: 'Pomar Abandonado?',
    rumorDescription: 'Restos de um antigo pomar senhorial resistem num vale abrigado a leste.',
  });

  // 6. Sul (-1, 2) — Trilha da Caçada (conectada pela bifurcação em (0, 1)!)
  patch(-1, 2, {
    baseTile: 'road_m',
    baseRotation: 4,
    terrainFeature: 'trees_a_medium',
    poiModel: 'archery_green',
    poiRotation: 0,
    poiScale: 0.84,
    visibility: 'hidden',
    title: 'Trilha da Caçada',
    description:
      'Picada marcada por rastros fundos na neve e troncos arranhados. Território de caça de inverno, peles grossas e grandes javalis dos Vosges.',
    rumorTitle: 'Trilha de Caça?',
    rumorDescription: 'Rastros pesados cruzam a mata ao sul em busca de bolotas sob a neve.',
  });

  // 7. Sudoeste afastado (-4, 4) — Saint-Benoît-des-Bois (anel 4, ~12 km, bem longe de Monet)
  patch(-4, 4, {
    baseTile: 'grass',
    baseRotation: 2,
    terrainFeature: 'trees_b_small',
    poiModel: 'tavern_red',
    poiRotation: 1,
    poiScale: 0.86,
    visibility: 'hidden',
    title: 'Saint-Benoît-des-Bois',
    description:
      'Vilarejo vivo no vale a sudoeste, com moinho, taverna e fazendas. Lugar de comércio e escambo de farinha, leite, fitas vermelhas, frutas trazidas por mascates e notícias da região.',
    rumorTitle: 'Vilarejo no Vale?',
    rumorDescription: 'Fumaça de chaminés e o ritmo de um moinho vêm de um vale habitado bem a sudoeste.',
  });

  // 8. Nordeste afastado (4, -4) — Priorado de Saint-Laurent (anel 4, ~12 km)
  patch(4, -4, {
    baseTile: 'grass',
    baseRotation: 0,
    terrainFeature: 'trees_a_small',
    poiModel: 'church_blue',
    poiRotation: 3,
    poiScale: 0.86,
    visibility: 'hidden',
    title: 'Priorado de Saint-Laurent',
    description:
      'Pequeno priorado de pedra nas colinas ao nordeste. Os monges produzem velas e ervas medicinais, guardam especiarias raras (canela e cravo) e preservam manuscritos antigos.',
    rumorTitle: 'Sino nas Colinas?',
    rumorDescription: 'Nos dias claros, o toque distante de um sino ecoa das colinas a nordeste.',
  });

  // 9. Noroeste afastado (-1, -3) — Mina Velha de Ferro (anel 4, ~12 km, risco alto — bandidos)
  patch(-1, -3, {
    baseTile: 'grass',
    baseRotation: 4,
    terrainFeature: 'rock_b',
    poiModel: 'mine_red',
    poiRotation: 2,
    poiScale: 0.88,
    heightLevel: Math.max(3, byKey.get('-1,-3')?.heightLevel ?? 3),
    visibility: 'hidden',
    title: 'Mina Velha de Ferro',
    description:
      'Antiga mina encravada nas serras a noroeste, hoje ocupada e vigiada por bandidos armados. Área de alto risco — retomar o local garantiria ferro e minérios para o castelo.',
    rumorTitle: 'Mina nas Serras?',
    rumorDescription: 'Corre o boato de que salteadores tomaram uma antiga mina de ferro nas encostas a noroeste.',
  });

  // 10. Sul-Sudoeste afastado (-2, 3) — Fazenda Queimada (anel 3, ~9 km)
  patch(-2, 3, {
    baseTile: 'grass',
    baseRotation: 4,
    terrainFeature: 'trees_b_cut',
    poiModel: 'ruins_destroyed',
    poiRotation: 4,
    poiScale: 0.9,
    visibility: 'hidden',
    title: 'Fazenda Queimada',
    description:
      'Estância incendiada nos campos ao sul-sudoeste, ao longo da antiga trilha que descia para Monet. Paredes enegrecidas guardam vestígios de alguém que investigava a região recentemente.',
    rumorTitle: 'Fazenda em Ruínas?',
    rumorDescription: 'Restos carbonizados de uma fazenda marcam o caminho antigo entre o vale e Monet.',
  });

  // 11. Sudeste mais longe (1, 3) — Ruínas de Monet (anel 4, ~12 km, único rumor inicial!)
  patch(1, 3, {
    baseTile: 'grass',
    baseRotation: 0,
    terrainFeature: 'hills_b',
    poiModel: 'ruins_destroyed',
    poiRotation: 1,
    poiScale: 0.96,
    visibility: 'rumored',
    title: 'Ruínas de Monet',
    description:
      'Antigo povoado arruinado e silencioso além das colinas a sudeste. Guarda adegas antigas, especiarias seladas, ferramentas de forja e perigos sob a neve.',
    rumorTitle: 'Ruínas de Monet (Boato)',
    rumorDescription:
      'Gautier comentou sobre um povoado saqueado há décadas bem mais a sudeste — rico em sucata, adegas e ferramentas, mas ninguém volta de lá vivo.',
  });
}

async function main() {
  const opts = parseArgs();
  const coords = generateHexDisk(opts.radius);
  const points = coords.map((c) => hexToLatLon(c.q, c.r, opts.lat, opts.lon, opts.scaleKm));

  console.log(
    `🌍 Gerando mapa "${opts.title}" (${coords.length} hexágonos, raio ${opts.radius}, ${opts.scaleKm} km/hex)...`
  );
  console.log(`📍 Centro geográfico: ${opts.lat.toFixed(4)}, ${opts.lon.toFixed(4)}`);

  let elevationResult: { elevations: number[]; source: string };
  try {
    elevationResult = await fetchElevationsTerrarium(points);
  } catch (err) {
    console.warn('⚠️ Terrarium indisponível, tentando Open-Meteo...', err);
    elevationResult = await fetchElevationsOpenMeteo(points);
  }

  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const minLat = Math.min(...lats) - 0.02;
  const maxLat = Math.max(...lats) + 0.02;
  const minLon = Math.min(...lons) - 0.02;
  const maxLon = Math.max(...lons) + 0.02;

  console.log('💧 Consultando hidrografia real no OpenStreetMap (Overpass)...');
  const waterPts = await fetchOsmWaterFeatures(minLat, minLon, maxLat, maxLon);
  console.log(`   Encontrados ${waterPts.length} trechos de água reais na região.`);

  const minElev = Math.min(...elevationResult.elevations);
  const maxElev = Math.max(...elevationResult.elevations);
  const elevSpan = Math.max(1, maxElev - minElev);

  const hexes: HexTile[] = coords.map((coord, idx) => {
    const pt = points[idx];
    const elev = elevationResult.elevations[idx];
    // Normaliza em 6 degraus (0..5) preservando o contraste real do relevo
    const normalized = (elev - minElev) / elevSpan;
    const heightLevel = Math.min(5, Math.max(0, Math.round(normalized * 5)));

    // Verifica proximidade com lagos/rios reais do OSM
    const matchRadiusKm = opts.scaleKm * 0.45;
    let hasLake = false;
    let hasRiver = false;
    for (const wp of waterPts) {
      if (approxKm(pt.lat, pt.lon, wp.lat, wp.lon) <= matchRadiusKm) {
        if (wp.kind === 'lake') hasLake = true;
        else hasRiver = true;
      }
    }

    const terrain = classifyTerrain(coord.q, coord.r, heightLevel, hasLake, hasRiver);

    return {
      q: coord.q,
      r: coord.r,
      elevationMeters: elev,
      heightLevel,
      baseTile: terrain.baseTile,
      baseRotation: terrain.baseRotation,
      terrainFeature: terrain.terrainFeature,
      terrainRotation: terrain.terrainRotation,
      poiModel: null,
      poiRotation: 0,
      visibility: 'hidden',
      title: '',
      description: '',
      lat: Number(pt.lat.toFixed(5)),
      lon: Number(pt.lon.toFixed(5)),
    };
  });

  if (opts.preset === 'vosges') {
    applyVosgesCampaignPOIs(hexes);
  } else {
    // Em mapas genéricos, revela o hex central para começar
    const center = hexes.find((h) => h.q === 0 && h.r === 0);
    if (center) {
      center.visibility = 'populated';
      center.title = opts.title;
      center.description = 'Ponto inicial da expedição.';
      center.poiModel = 'castle_blue';
    }
  }

  // Aplica boas práticas de World Design (padding de degraus com hills_* + zero hexes vazios)
  applyWorldDesignPass(hexes);

  const mapData: HexMapData = {
    version: 1,
    slug: opts.slug,
    title: opts.title,
    subtitle: opts.subtitle,
    hexScaleKm: opts.scaleKm,
    radius: opts.radius,
    atmosphere: opts.atmosphere,
    partyHex: { q: 0, r: 0 },
    regionMeta: {
      centerLat: opts.lat,
      centerLon: opts.lon,
      regionName: opts.regionName,
      elevationSource: elevationResult.source,
      minElevationMeters: minElev,
      maxElevationMeters: maxElev,
      generatedAt: new Date().toISOString(),
    },
    hexes,
  };

  const fullOutPath = path.resolve(process.cwd(), opts.outPath);
  await fs.mkdir(path.dirname(fullOutPath), { recursive: true });
  await fs.writeFile(fullOutPath, JSON.stringify(mapData, null, 2), 'utf-8');
  console.log(`✅ Mapa salvo em ${fullOutPath}`);
  console.log(
    `⛰️ Relevo real: ${minElev}m a ${maxElev}m (${elevationResult.source})`
  );

  if (opts.alsoWriteDefaultSrc) {
    const srcOut = path.resolve(process.cwd(), 'src/data/vosges-map.json');
    await fs.mkdir(path.dirname(srcOut), { recursive: true });
    await fs.writeFile(srcOut, JSON.stringify(mapData, null, 2), 'utf-8');
    console.log(`✅ Preset embutido atualizado em ${srcOut}`);
  }
}

main().catch((err) => {
  console.error('❌ Erro ao gerar região:', err);
  process.exit(1);
});
