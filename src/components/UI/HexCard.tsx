import { X } from 'lucide-react';
import { hexDistance } from '../../lib/hexMath';
import type { AxialCoord, HexTile } from '../../types/map';

interface HexCardProps {
  hex: HexTile;
  partyHex: AxialCoord;
  hexScaleKm: number;
  onClose: () => void;
}

export function HexCard({ hex, partyHex, hexScaleKm, onClose }: HexCardProps) {
  const distHexes = hexDistance(partyHex, hex);
  const distKm = distHexes * hexScaleKm;
  const isHere = distHexes === 0;

  const heading =
    hex.visibility === 'populated'
      ? hex.title || 'Região explorada'
      : hex.visibility === 'rumored'
        ? hex.rumorTitle || 'Rumor local'
        : 'Terreno explorado';

  const body =
    hex.visibility === 'populated'
      ? hex.description || 'Área conhecida pelo grupo.'
      : hex.visibility === 'rumored'
        ? hex.rumorDescription || 'Boatos indicam que há algo a investigar nesta direção.'
        : 'Terreno mapeado pelo grupo, sem pontos de interesse marcados.';

  const metaParts: string[] = [
    isHere ? 'Grupo está aqui' : `${distKm} km do grupo (${distHexes} hex)`,
  ];
  if (hex.elevationMeters > 0) {
    metaParts.push(`${hex.elevationMeters} m`);
  }
  metaParts.push(`(${hex.q}, ${hex.r})`);

  return (
    <aside
      key={`${hex.q},${hex.r}`}
      className="ui-panel-strong animate-ui-up fixed bottom-4 left-4 right-4 z-30 mx-auto max-w-md rounded-2xl p-4 sm:left-4 sm:right-auto sm:mx-0 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-[18px] font-bold leading-snug tracking-[-0.02em]">
            {heading}
          </h2>
          <p
            className="mt-1 text-[13px] tabular-nums"
            style={{ color: 'var(--ui-muted)' }}
          >
            {metaParts.join(' · ')}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="ui-btn-ghost shrink-0 rounded-lg p-1.5"
          style={{ color: 'var(--ui-muted)' }}
          aria-label="Fechar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="ui-divider my-3.5 h-px w-full" />

      <p className="max-w-[65ch] text-[14px] leading-relaxed">{body}</p>
    </aside>
  );
}
