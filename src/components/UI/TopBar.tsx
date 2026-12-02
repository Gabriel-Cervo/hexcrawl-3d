import {
  CloudMoon,
  Eye,
  EyeOff,
  FolderOpen,
  Moon,
  Share2,
  Snowflake,
  Sun,
  Tag,
} from 'lucide-react';
import type { AtmospherePreset, HexMapData } from '../../types/map';

export type UiTheme = 'light' | 'dark';

interface TopBarProps {
  map: HexMapData;
  isGm: boolean;
  previewAsPlayer: boolean;
  showLabels: boolean;
  theme: UiTheme;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  onToggleTheme: () => void;
  onTogglePreviewPlayer: () => void;
  onToggleLabels: () => void;
  onChangeAtmosphere: (preset: AtmospherePreset) => void;
  onOpenShare: () => void;
  onOpenManager: () => void;
}

const ATMOSPHERE_OPTIONS: Array<{
  id: AtmospherePreset;
  label: string;
  icon: typeof Sun;
}> = [
  { id: 'sunny', label: 'Sol', icon: Sun },
  { id: 'yule', label: 'Yule', icon: Snowflake },
  { id: 'twilight', label: 'Crepúsculo', icon: CloudMoon },
];

export function TopBar({
  map,
  isGm,
  previewAsPlayer,
  showLabels,
  theme,
  saveStatus,
  onToggleTheme,
  onTogglePreviewPlayer,
  onToggleLabels,
  onChangeAtmosphere,
  onOpenShare,
  onOpenManager,
}: TopBarProps) {
  const subtitleParts = [map.subtitle, `${map.hexScaleKm} km/hex`];
  if (isGm && saveStatus === 'saving') subtitleParts.push('Salvando...');
  if (isGm && saveStatus === 'saved') subtitleParts.push('Salvo');
  if (isGm && saveStatus === 'error') subtitleParts.push('Erro ao salvar');

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-start justify-between gap-2 p-3 sm:p-4">
      {/* Identidade do Mapa — sem badge decorativo, protagonismo no título */}
      <div className="ui-panel pointer-events-auto min-w-0 max-w-[56vw] rounded-2xl px-4 py-2.5 sm:max-w-md xl:max-w-xl">
        <h1 className="truncate font-serif text-[16px] font-bold tracking-[-0.02em] sm:text-[18px]">
          {map.title}
        </h1>
        <p
          className="mt-0.5 truncate text-[13px] tabular-nums"
          style={{ color: 'var(--ui-muted)' }}
        >
          {subtitleParts.join(' · ')}
        </p>
      </div>

      {/* Controles agrupados em barras limpas (sem parede de botões soltos) */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        {/* Controle segmentado de atmosfera (Mestre) */}
        {isGm && !previewAsPlayer && (
          <div
            className="ui-panel flex items-center rounded-2xl p-1"
            role="group"
            aria-label="Atmosfera do mapa"
          >
            {ATMOSPHERE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = map.atmosphere === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeAtmosphere(opt.id)}
                  className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] font-medium transition-colors"
                  style={{
                    background: active ? 'var(--ui-segment-active)' : 'transparent',
                    color: active ? 'var(--ui-text)' : 'var(--ui-muted)',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
                  }}
                  title={`Atmosfera: ${opt.label}`}
                  aria-label={`Atmosfera: ${opt.label}`}
                  aria-pressed={active}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="hidden xl:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Barra unificada de ações + alternador de tema */}
        <div className="ui-panel flex items-center rounded-2xl p-1">
          {/* Alternar tema Claro / Escuro */}
          <button
            type="button"
            onClick={onToggleTheme}
            className="ui-btn-ghost flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] font-medium"
            title={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
            aria-label={theme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro'}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 shrink-0" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" />
            )}
            <span className="hidden 2xl:inline">
              {theme === 'dark' ? 'Claro' : 'Escuro'}
            </span>
          </button>

          <span className="ui-divider mx-0.5 h-5 w-px shrink-0" />

          {/* Mostrar/ocultar nomes */}
          <button
            type="button"
            onClick={onToggleLabels}
            className="ui-btn-ghost flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] font-medium"
            style={{
              color: showLabels ? 'var(--ui-text)' : 'var(--ui-muted)',
              background: showLabels ? 'var(--ui-segment-bg)' : 'transparent',
            }}
            title="Mostrar ou ocultar nomes dos locais"
            aria-label="Mostrar ou ocultar nomes dos locais"
            aria-pressed={showLabels}
          >
            <Tag className="h-4 w-4 shrink-0" />
            <span className="hidden lg:inline">Nomes</span>
          </button>

          {isGm && (
            <>
              <span className="ui-divider mx-0.5 h-5 w-px shrink-0" />

              {/* Ver como Jogador */}
              <button
                type="button"
                onClick={onTogglePreviewPlayer}
                className="ui-btn-ghost flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] font-medium"
                style={
                  previewAsPlayer
                    ? { background: 'var(--ui-accent-soft)', color: 'var(--ui-accent)' }
                    : undefined
                }
                title={
                  previewAsPlayer
                    ? 'Voltar para a visão do mestre'
                    : 'Ver exatamente como os jogadores enxergam'
                }
                aria-label={previewAsPlayer ? 'Voltar p/ Mestre' : 'Ver como Jogador'}
              >
                {previewAsPlayer ? (
                  <EyeOff className="h-4 w-4 shrink-0" />
                ) : (
                  <Eye className="h-4 w-4 shrink-0" />
                )}
                <span className="hidden lg:inline">
                  {previewAsPlayer ? 'Voltar p/ Mestre' : 'Ver como Jogador'}
                </span>
              </button>

              <span className="ui-divider mx-0.5 h-5 w-px shrink-0" />

              {/* Gerenciar Mapas */}
              <button
                type="button"
                onClick={onOpenManager}
                className="ui-btn-ghost flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] font-medium"
                title="Gerenciar mapas, criar novo ou importar/exportar JSON"
                aria-label="Mapas"
              >
                <FolderOpen className="h-4 w-4 shrink-0" />
                <span className="hidden lg:inline">Mapas</span>
              </button>

              <span className="ui-divider mx-0.5 h-5 w-px shrink-0" />

              {/* Única ação principal destacada */}
              <button
                type="button"
                onClick={onOpenShare}
                className="ui-btn-accent flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-semibold"
                title="Links de jogadores e mestre"
                aria-label="Links"
              >
                <Share2 className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Links</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
