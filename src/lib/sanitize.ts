import type { HexMapData, HexTile } from '../types/map';

/**
 * Remove qualquer informação secreta de hexágonos que ainda não foram revelados
 * para os jogadores. A mesma regra é aplicada no servidor (supabase/schema.sql).
 */
export function sanitizeHexForPlayer(hex: HexTile): HexTile {
  if (hex.visibility === 'hidden') {
    return {
      q: hex.q,
      r: hex.r,
      elevationMeters: 0,
      heightLevel: 1,
      baseTile: 'grass',
      baseRotation: 0,
      terrainFeature: null,
      terrainRotation: 0,
      poiModel: null,
      poiRotation: 0,
      visibility: 'hidden',
      title: '',
      description: '',
    };
  }

  if (hex.visibility === 'rumored') {
    return {
      q: hex.q,
      r: hex.r,
      elevationMeters: hex.elevationMeters,
      heightLevel: hex.heightLevel,
      baseTile: hex.baseTile,
      baseRotation: hex.baseRotation,
      terrainFeature: hex.terrainFeature,
      terrainRotation: hex.terrainRotation,
      poiModel: null,
      poiRotation: 0,
      visibility: 'rumored',
      title: hex.rumorTitle || 'Local Desconhecido',
      description: hex.rumorDescription || 'Rumores apontam que há algo nesta região.',
      rumorTitle: hex.rumorTitle,
      rumorDescription: hex.rumorDescription,
    };
  }

  if (hex.visibility === 'terrain') {
    return {
      q: hex.q,
      r: hex.r,
      elevationMeters: hex.elevationMeters,
      heightLevel: hex.heightLevel,
      baseTile: hex.baseTile,
      baseRotation: hex.baseRotation,
      terrainFeature: hex.terrainFeature,
      terrainRotation: hex.terrainRotation,
      poiModel: null,
      poiRotation: 0,
      visibility: 'terrain',
      title: '',
      description: '',
    };
  }

  // 'populated': tudo público visível
  return { ...hex };
}

export function sanitizeMapForPlayers(map: HexMapData): HexMapData {
  return {
    ...map,
    hexes: map.hexes.map(sanitizeHexForPlayer),
  };
}
