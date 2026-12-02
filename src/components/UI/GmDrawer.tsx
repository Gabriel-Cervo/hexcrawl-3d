import { useState } from 'react';
import { RotateCw, X } from 'lucide-react';
import { BASE_TILES, POI_MODELS, TERRAIN_FEATURES, type AssetCatalogItem } from '../../data/catalog';
import type { AxialCoord, HexTile, VisibilityState } from '../../types/map';

interface GmDrawerProps {
  hex: HexTile;
  partyHex: AxialCoord;
  onUpdateHex: (q: number, r: number, patch: Partial<HexTile>) => void;
  onMoveParty: (coord: AxialCoord) => void;
  onRevealNeighbors: (coord: AxialCoord) => void;
  onClose: () => void;
}

const VISIBILITY_OPTIONS: Array<{
  state: VisibilityState;
  label: string;
}> = [
  { state: 'hidden', label: 'Oculto' },
  { state: 'rumored', label: 'Rumor' },
  { state: 'terrain', label: 'Terreno' },
  { state: 'populated', label: 'Populado' },
];

function GroupedSelect({
  label,
  value,
  items,
  allowNone,
  onChange,
  onRotate,
  rotationDeg,
}: {
  label: string;
  value: string;
  items: AssetCatalogItem[];
  allowNone?: boolean;
  onChange: (val: string) => void;
  onRotate: () => void;
  rotationDeg: number;
}) {
  const groups = Array.from(new Set(items.map((i) => i.group)));

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="text-[13px] font-medium" style={{ color: 'var(--ui-muted)' }}>
          {label}
        </label>
        <button
          type="button"
          onClick={onRotate}
          className="ui-btn-ghost inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[13px] tabular-nums"
          style={{ color: 'var(--ui-muted)' }}
          title="Girar peça em 60°"
        >
          <RotateCw className="h-3.5 w-3.5" /> {rotationDeg}°
        </button>
      </div>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="ui-input w-full rounded-xl px-3 py-2 text-[14px]"
      >
        {allowNone && <option value="">Nenhum</option>}
        {groups.map((grp) => (
          <optgroup key={grp} label={grp}>
            {items
              .filter((i) => i.group === grp)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}

export function GmDrawer({
  hex,
  partyHex,
  onUpdateHex,
  onMoveParty,
  onRevealNeighbors,
  onClose,
}: GmDrawerProps) {
  const [tab, setTab] = useState<'info' | '3d'>('info');
  const isPartyHere = partyHex.q === hex.q && partyHex.r === hex.r;

  const patch = (updates: Partial<HexTile>) => onUpdateHex(hex.q, hex.r, updates);

  return (
    <aside className="ui-panel-strong animate-ui-right fixed bottom-3 right-3 top-[5.25rem] z-30 flex w-[calc(100vw-1.5rem)] max-w-sm flex-col overflow-hidden rounded-2xl">
      {/* Cabeçalho direto no título */}
      <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
        <div className="min-w-0">
          <h2 className="truncate font-serif text-[18px] font-bold leading-snug tracking-[-0.02em]">
            {hex.title || `Hex (${hex.q}, ${hex.r})`}
          </h2>
          <p
            className="mt-0.5 text-[13px] tabular-nums"
            style={{ color: 'var(--ui-muted)' }}
          >
            ({hex.q}, {hex.r}) · {hex.elevationMeters} m de altitude
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ui-btn-ghost shrink-0 rounded-lg p-1.5"
          style={{ color: 'var(--ui-muted)' }}
          aria-label="Fechar painel"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="ui-divider h-px w-full" />

      {/* Fog of War em controle segmentado conectado */}
      <div className="space-y-3 px-4 py-3.5">
        <div className="text-[13px] font-medium" style={{ color: 'var(--ui-muted)' }}>
          Visão dos jogadores
        </div>

        <div
          className="grid grid-cols-4 rounded-xl p-1"
          style={{ background: 'var(--ui-segment-bg)' }}
          role="group"
          aria-label="Estado de visibilidade do hexágono"
        >
          {VISIBILITY_OPTIONS.map((opt) => {
            const active = hex.visibility === opt.state;
            return (
              <button
                key={opt.state}
                type="button"
                onClick={() => patch({ visibility: opt.state })}
                className="rounded-lg py-1.5 text-center text-[13px] font-medium transition-colors"
                style={{
                  background: active ? 'var(--ui-segment-active)' : 'transparent',
                  color: active ? 'var(--ui-text)' : 'var(--ui-muted)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
                }}
                aria-pressed={active}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* 1 ação principal destacada + 1 ação secundária leve */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => onRevealNeighbors({ q: hex.q, r: hex.r })}
            className="ui-btn-accent rounded-xl px-3.5 py-2 text-[13px] font-semibold"
            title="Revela o terreno dos 6 hexágonos vizinhos ainda ocultos"
          >
            Revelar vizinhos
          </button>

          <button
            type="button"
            onClick={() => onMoveParty({ q: hex.q, r: hex.r })}
            disabled={isPartyHere}
            className="ui-btn-ghost rounded-xl px-3 py-2 text-[13px] font-medium disabled:opacity-50"
            style={{ color: isPartyHere ? 'var(--ui-muted)' : 'var(--ui-text)' }}
          >
            {isPartyHere ? 'Grupo está aqui' : 'Mover grupo'}
          </button>
        </div>
      </div>

      {/* Abas simples */}
      <div
        className="grid grid-cols-2 text-[13px] font-medium"
        style={{
          borderTop: '1px solid var(--ui-divider)',
          borderBottom: '1px solid var(--ui-divider)',
        }}
      >
        <button
          type="button"
          onClick={() => setTab('info')}
          className="py-2.5 text-center transition-colors"
          style={{
            color: tab === 'info' ? 'var(--ui-text)' : 'var(--ui-muted)',
            borderBottom:
              tab === 'info' ? '2px solid var(--ui-accent)' : '2px solid transparent',
          }}
        >
          Texto do card
        </button>
        <button
          type="button"
          onClick={() => setTab('3d')}
          className="py-2.5 text-center transition-colors"
          style={{
            color: tab === '3d' ? 'var(--ui-text)' : 'var(--ui-muted)',
            borderBottom:
              tab === '3d' ? '2px solid var(--ui-accent)' : '2px solid transparent',
          }}
        >
          Peças 3D
        </button>
      </div>

      {/* Conteúdo das abas (sem caixas aninhadas, apenas divisores de 1px) */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {tab === 'info' ? (
          <>
            <div>
              <label
                className="mb-1.5 block text-[13px] font-medium"
                style={{ color: 'var(--ui-muted)' }}
              >
                Nome do local
              </label>
              <input
                type="text"
                value={hex.title}
                onChange={(e) => patch({ title: e.target.value })}
                placeholder="Ex: Castelo de Valgris"
                className="ui-input w-full rounded-xl px-3 py-2 text-[14px]"
              />
            </div>

            <div>
              <label
                className="mb-1.5 block text-[13px] font-medium"
                style={{ color: 'var(--ui-muted)' }}
              >
                Descrição pública
              </label>
              <textarea
                rows={4}
                value={hex.description}
                onChange={(e) => patch({ description: e.target.value })}
                placeholder="Descrição exibida aos jogadores quando o local for descoberto..."
                className="ui-input w-full resize-none rounded-xl px-3 py-2 text-[14px] leading-relaxed"
              />
            </div>

            <div className="ui-divider h-px w-full" />

            <div className="space-y-3">
              <div className="text-[13px] font-semibold">Quando em estado de rumor</div>
              <div>
                <label
                  className="mb-1.5 block text-[13px] font-medium"
                  style={{ color: 'var(--ui-muted)' }}
                >
                  Título do rumor
                </label>
                <input
                  type="text"
                  value={hex.rumorTitle ?? ''}
                  onChange={(e) => patch({ rumorTitle: e.target.value })}
                  placeholder="Ex: Ruínas ao sudeste?"
                  className="ui-input w-full rounded-xl px-3 py-2 text-[14px]"
                />
              </div>
              <div>
                <label
                  className="mb-1.5 block text-[13px] font-medium"
                  style={{ color: 'var(--ui-muted)' }}
                >
                  Boato ouvido pelo grupo
                </label>
                <textarea
                  rows={2}
                  value={hex.rumorDescription ?? ''}
                  onChange={(e) => patch({ rumorDescription: e.target.value })}
                  placeholder="O que ouviram falar antes de chegar lá..."
                  className="ui-input w-full resize-none rounded-xl px-3 py-2 text-[14px] leading-relaxed"
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[13px]">
                <label className="font-medium" style={{ color: 'var(--ui-muted)' }}>
                  Altura do relevo
                </label>
                <span className="tabular-nums font-medium">
                  Nível {hex.heightLevel} · {hex.elevationMeters} m
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={6}
                step={1}
                value={hex.heightLevel}
                onChange={(e) => patch({ heightLevel: Number(e.target.value) })}
                className="w-full"
                style={{ accentColor: 'var(--ui-accent)' }}
              />
            </div>

            <div className="ui-divider h-px w-full" />

            <GroupedSelect
              label="Terreno base"
              value={hex.baseTile}
              items={BASE_TILES}
              onChange={(val) => patch({ baseTile: val })}
              onRotate={() => patch({ baseRotation: (hex.baseRotation + 1) % 6 })}
              rotationDeg={hex.baseRotation * 60}
            />

            <GroupedSelect
              label="Natureza e relevo (visível em Terreno)"
              value={hex.terrainFeature ?? ''}
              items={TERRAIN_FEATURES}
              allowNone
              onChange={(val) => patch({ terrainFeature: val || null })}
              onRotate={() => patch({ terrainRotation: (hex.terrainRotation + 1) % 6 })}
              rotationDeg={hex.terrainRotation * 60}
            />

            <GroupedSelect
              label="Miniatura do local (visível em Populado)"
              value={hex.poiModel ?? ''}
              items={POI_MODELS}
              allowNone
              onChange={(val) => patch({ poiModel: val || null })}
              onRotate={() => patch({ poiRotation: (hex.poiRotation + 1) % 6 })}
              rotationDeg={hex.poiRotation * 60}
            />

            {hex.poiModel && (
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[13px]">
                  <label className="font-medium" style={{ color: 'var(--ui-muted)' }}>
                    Escala da miniatura
                  </label>
                  <span className="tabular-nums font-medium">
                    {(hex.poiScale ?? 0.85).toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.4}
                  step={0.05}
                  value={hex.poiScale ?? 0.85}
                  onChange={(e) => patch({ poiScale: Number(e.target.value) })}
                  className="w-full"
                  style={{ accentColor: 'var(--ui-accent)' }}
                />
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
