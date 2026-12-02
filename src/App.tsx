import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { HexMapScene } from './components/Scene3D/HexMapScene';
import { GmDrawer } from './components/UI/GmDrawer';
import { HexCard } from './components/UI/HexCard';
import { MapManagerModal } from './components/UI/MapManagerModal';
import { ShareModal } from './components/UI/ShareModal';
import { TopBar, type UiTheme } from './components/UI/TopBar';
import { hexDistance, hexKey } from './lib/hexMath';
import { sanitizeMapForPlayers } from './lib/sanitize';
import {
  getDefaultVosgesMap,
  loadMap,
  publishOrCreateMap,
  saveMap,
  subscribeToMapUpdates,
} from './lib/storage';
import type { AtmospherePreset, AxialCoord, HexMapData, HexTile, SyncMode } from './types/map';

const THEME_STORAGE_KEY = 'hexcrawl3d:ui-theme';

function getInitialTheme(): UiTheme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    if (window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  } catch {
    // fallback silencioso
  }
  return 'dark';
}

function parseUrlRoute(): { slug: string; gmSecret: string | null } {
  const pathMatch = window.location.pathname.match(/^\/m\/([^/]+)/);
  const slug = pathMatch ? decodeURIComponent(pathMatch[1]) : 'vosges';
  const params = new URLSearchParams(window.location.search);
  const gmSecret = params.get('gm');
  return { slug, gmSecret };
}

export default function App() {
  const [{ slug, gmSecret: initialSecret }, setRoute] = useState(parseUrlRoute);
  const [theme, setTheme] = useState<UiTheme>(getInitialTheme);
  const [map, setMap] = useState<HexMapData | null>(null);
  const [isGm, setIsGm] = useState(false);
  const [gmSecret, setGmSecret] = useState<string | null>(initialSecret);
  const [syncMode, setSyncMode] = useState<SyncMode>('local');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const [selectedKey, setSelectedKey] = useState<string | null>('0,0');
  const [previewAsPlayer, setPreviewAsPlayer] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [cameraResetTick, setCameraResetTick] = useState(0);

  const saveTimerRef = useRef<number | null>(null);

  // Sincroniza data-theme no elemento raiz e salva preferência local
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignora em modo privado restrito
    }
  }, [theme]);

  // Atalho Escape para fechar modais ou desmarcar hex
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (shareOpen) {
        setShareOpen(false);
      } else if (managerOpen) {
        setManagerOpen(false);
      } else if (selectedKey) {
        setSelectedKey(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shareOpen, managerOpen, selectedKey]);

  // Carrega o mapa conforme a URL atual
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loadMap(slug, initialSecret)
      .then((res) => {
        if (!active) return;
        setMap(res.map);
        setIsGm(res.isGm);
        setGmSecret(res.gmSecret);
        setSyncMode(res.mode);
        setNotice(res.notice ?? null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro ao carregar mapa.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, initialSecret]);

  // Escuta atualizações em tempo real (Supabase Realtime ou BroadcastChannel local)
  useEffect(() => {
    if (!map) return;
    return subscribeToMapUpdates(slug, isGm, syncMode, (nextMap) => {
      setMap(nextMap);
    });
  }, [slug, isGm, syncMode, Boolean(map)]);

  // Persistência com debounce suave
  const persistMap = useCallback(
    (nextMap: HexMapData, immediate = false) => {
      if (!isGm) return;
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }

      const run = () => {
        setSaveStatus('saving');
        saveMap(slug, gmSecret, nextMap, syncMode)
          .then(() => setSaveStatus('saved'))
          .catch(() => setSaveStatus('error'));
      };

      if (immediate) {
        run();
      } else {
        setSaveStatus('saving');
        saveTimerRef.current = window.setTimeout(run, 350);
      }
    },
    [isGm, slug, gmSecret, syncMode]
  );

  const effectiveGmView = isGm && !previewAsPlayer;

  const displayedMap = useMemo(() => {
    if (!map) return null;
    if (effectiveGmView) return map;
    return sanitizeMapForPlayers(map);
  }, [map, effectiveGmView]);

  const selectedHex = useMemo(() => {
    if (!displayedMap || !selectedKey) return null;
    return displayedMap.hexes.find((h) => hexKey(h.q, h.r) === selectedKey) ?? null;
  }, [displayedMap, selectedKey]);

  const fogStats = useMemo(() => {
    if (!map) return null;
    let revealed = 0;
    let rumored = 0;
    for (const h of map.hexes) {
      if (h.visibility === 'populated' || h.visibility === 'terrain') revealed++;
      else if (h.visibility === 'rumored') rumored++;
    }
    return { revealed, rumored, total: map.hexes.length };
  }, [map]);

  const handleUpdateHex = useCallback(
    (q: number, r: number, patch: Partial<HexTile>) => {
      setMap((prev) => {
        if (!prev) return prev;
        const next: HexMapData = {
          ...prev,
          hexes: prev.hexes.map((h) => (h.q === q && h.r === r ? { ...h, ...patch } : h)),
        };
        const isImmediate = 'visibility' in patch || 'poiModel' in patch || 'baseTile' in patch;
        persistMap(next, isImmediate);
        return next;
      });
    },
    [persistMap]
  );

  const handleMoveParty = useCallback(
    (coord: AxialCoord) => {
      setMap((prev) => {
        if (!prev) return prev;
        const next: HexMapData = { ...prev, partyHex: coord };
        persistMap(next, true);
        return next;
      });
    },
    [persistMap]
  );

  const handleRevealNeighbors = useCallback(
    (coord: AxialCoord) => {
      setMap((prev) => {
        if (!prev) return prev;
        const next: HexMapData = {
          ...prev,
          hexes: prev.hexes.map((h) => {
            if (hexDistance(coord, h) === 1 && h.visibility === 'hidden') {
              return { ...h, visibility: 'terrain' };
            }
            return h;
          }),
        };
        persistMap(next, true);
        return next;
      });
    },
    [persistMap]
  );

  const handleChangeAtmosphere = useCallback(
    (preset: AtmospherePreset) => {
      setMap((prev) => {
        if (!prev) return prev;
        const next: HexMapData = { ...prev, atmosphere: preset };
        persistMap(next, true);
        return next;
      });
    },
    [persistMap]
  );

  const handleUpdateMeta = useCallback(
    (patch: Partial<Pick<HexMapData, 'title' | 'subtitle' | 'hexScaleKm'>>) => {
      setMap((prev) => {
        if (!prev) return prev;
        const next: HexMapData = { ...prev, ...patch };
        persistMap(next, false);
        return next;
      });
    },
    [persistMap]
  );

  const handlePublishToCloud = useCallback(async () => {
    if (!map) return;
    const res = await publishOrCreateMap(map.slug || 'vosges', map);
    const nextUrl = `/m/${res.slug}?gm=${res.gmSecret}`;
    window.history.replaceState(null, '', nextUrl);
    setRoute({ slug: res.slug, gmSecret: res.gmSecret });
    setSyncMode(res.mode);
    setGmSecret(res.gmSecret);
    setIsGm(true);
    setNotice(null);
  }, [map]);

  const handleReplaceMap = useCallback(async (nextMap: HexMapData, asNewSlug?: string) => {
    const res = await publishOrCreateMap(asNewSlug || nextMap.slug || 'mapa', nextMap);
    const updated: HexMapData = { ...nextMap, slug: res.slug };
    const nextUrl = `/m/${res.slug}?gm=${res.gmSecret}`;
    window.history.replaceState(null, '', nextUrl);
    setRoute({ slug: res.slug, gmSecret: res.gmSecret });
    setSyncMode(res.mode);
    setGmSecret(res.gmSecret);
    setIsGm(true);
    setMap(updated);
    setSelectedKey('0,0');
  }, []);

  const handleResetVosges = useCallback(() => {
    const fresh = getDefaultVosgesMap();
    setMap((prev) => {
      const merged = { ...fresh, slug: prev?.slug || 'vosges' };
      persistMap(merged, true);
      return merged;
    });
    setSelectedKey('0,0');
  }, [persistMap]);

  if (loading) {
    return (
      <div
        className="flex h-full w-full items-center justify-center"
        style={{ background: '#141b18', color: '#f3efe6' }}
      >
        <div className="text-center">
          <div
            className="mx-auto h-10 w-10 animate-spin rounded-full border-2"
            style={{ borderColor: 'rgba(201,149,76,0.25)', borderTopColor: '#c9954c' }}
          />
          <p className="mt-3 font-serif text-[14px] tracking-wide">Preparando tabuleiro 3D...</p>
        </div>
      </div>
    );
  }

  if (error || !displayedMap) {
    return (
      <div
        className="flex h-full w-full items-center justify-center p-6"
        style={{ background: '#141b18' }}
      >
        <div className="ui-panel-strong max-w-md rounded-2xl p-6 text-center">
          <h1 className="font-serif text-[18px] font-bold">Mapa indisponível</h1>
          <p className="mt-2 text-[14px]" style={{ color: 'var(--ui-muted)' }}>
            {error || 'Não foi possível carregar o mapa.'}
          </p>
          <a
            href="/"
            className="ui-btn-accent mt-4 inline-block rounded-xl px-4 py-2 text-[13px] font-semibold"
          >
            Abrir Vosges
          </a>
        </div>
      </div>
    );
  }

  const showPlayerCard = Boolean(
    selectedHex && !effectiveGmView && selectedHex.visibility !== 'hidden'
  );

  return (
    <div className="relative h-full w-full overflow-hidden">
      <TopBar
        map={displayedMap}
        isGm={isGm}
        previewAsPlayer={previewAsPlayer}
        showLabels={showLabels}
        theme={theme}
        saveStatus={saveStatus}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onTogglePreviewPlayer={() => setPreviewAsPlayer((v) => !v)}
        onToggleLabels={() => setShowLabels((v) => !v)}
        onChangeAtmosphere={handleChangeAtmosphere}
        onOpenShare={() => setShareOpen(true)}
        onOpenManager={() => setManagerOpen(true)}
      />

      {notice && (
        <div className="ui-panel fixed left-1/2 top-20 z-30 -translate-x-1/2 rounded-full px-4 py-1.5 text-[13px]">
          {notice}
        </div>
      )}

      {/* Cena 3D Principal */}
      <HexMapScene
        map={displayedMap}
        isGmView={effectiveGmView}
        selectedKey={selectedKey}
        showLabels={showLabels}
        suppressHtml={shareOpen || managerOpen}
        cameraResetTick={cameraResetTick}
        onSelectHex={(h) => setSelectedKey(h ? hexKey(h.q, h.r) : null)}
      />

      {/* Rodapé esquerdo: Centralizar câmera + resumo discreto do mestre */}
      {!showPlayerCard && (
        <div className="fixed bottom-4 left-4 z-20 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCameraResetTick((t) => t + 1)}
            className="ui-panel ui-btn-ghost flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium"
            title="Centralizar câmera e alinhar ao Norte"
          >
            <LocateFixed className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
            <span className="font-semibold" style={{ color: 'var(--ui-accent)' }}>
              N ↑
            </span>
            <span className="hidden opacity-45 sm:inline">·</span>
            <span className="hidden sm:inline">Centralizar</span>
          </button>

          {effectiveGmView && fogStats && (
            <div
              className="ui-panel hidden items-center rounded-full px-3.5 py-2 text-[13px] tabular-nums md:flex"
              style={{ color: 'var(--ui-muted)' }}
            >
              {fogStats.revealed} de {fogStats.total} revelados
              {fogStats.rumored > 0 ? ` · ${fogStats.rumored} rumor` : ''}
            </div>
          )}
        </div>
      )}

      {/* Painel do Mestre ou Card Minimalista do Jogador */}
      {selectedHex && effectiveGmView && (
        <GmDrawer
          hex={selectedHex}
          partyHex={displayedMap.partyHex}
          onUpdateHex={handleUpdateHex}
          onMoveParty={handleMoveParty}
          onRevealNeighbors={handleRevealNeighbors}
          onClose={() => setSelectedKey(null)}
        />
      )}

      {showPlayerCard && selectedHex && (
        <HexCard
          hex={selectedHex}
          partyHex={displayedMap.partyHex}
          hexScaleKm={displayedMap.hexScaleKm}
          onClose={() => setSelectedKey(null)}
        />
      )}

      {/* Modais do Mestre */}
      {shareOpen && isGm && (
        <ShareModal
          slug={slug}
          gmSecret={gmSecret}
          syncMode={syncMode}
          onPublishToCloud={handlePublishToCloud}
          onClose={() => setShareOpen(false)}
        />
      )}

      {managerOpen && isGm && map && (
        <MapManagerModal
          map={map}
          onUpdateMeta={handleUpdateMeta}
          onReplaceMap={handleReplaceMap}
          onResetVosges={handleResetVosges}
          onClose={() => setManagerOpen(false)}
        />
      )}
    </div>
  );
}
