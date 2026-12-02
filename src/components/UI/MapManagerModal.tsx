import { useRef, useState } from 'react';
import { Download, Plus, RotateCcw, Upload, X } from 'lucide-react';
import { generateHexDisk } from '../../lib/hexMath';
import type { AtmospherePreset, HexMapData, HexTile } from '../../types/map';

interface MapManagerModalProps {
  map: HexMapData;
  onUpdateMeta: (patch: Partial<Pick<HexMapData, 'title' | 'subtitle' | 'hexScaleKm'>>) => void;
  onReplaceMap: (nextMap: HexMapData, asNewSlug?: string) => Promise<void>;
  onResetVosges: () => void;
  onClose: () => void;
}

export function MapManagerModal({
  map,
  onUpdateMeta,
  onReplaceMap,
  onResetVosges,
  onClose,
}: MapManagerModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('Nova campanha');
  const [newRadius, setNewRadius] = useState(4);
  const [newScaleKm, setNewScaleKm] = useState(3);
  const [newAtmosphere, setNewAtmosphere] = useState<AtmospherePreset>('sunny');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${map.slug || 'mapa-hexcrawl'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as HexMapData;
      if (!parsed || !Array.isArray(parsed.hexes)) {
        throw new Error('JSON inválido: falta a lista de hexágonos.');
      }
      setBusy(true);
      await onReplaceMap(parsed, parsed.slug || file.name.replace(/\.json$/i, ''));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao importar JSON');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBlank = async () => {
    if (!newTitle.trim()) {
      setError('Informe um título para o novo mapa.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const slug = newTitle
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      const coords = generateHexDisk(newRadius);
      const hexes: HexTile[] = coords.map((c) => {
        const isCenter = c.q === 0 && c.r === 0;
        return {
          q: c.q,
          r: c.r,
          elevationMeters: isCenter ? 250 : 200,
          heightLevel: isCenter ? 2 : 1,
          baseTile: 'grass',
          baseRotation: 0,
          terrainFeature: isCenter ? null : 'trees_a_small',
          terrainRotation: Math.abs(c.q * 3 + c.r) % 6,
          poiModel: isCenter ? 'castle_blue' : null,
          poiRotation: 0,
          visibility: isCenter ? 'populated' : 'hidden',
          title: isCenter ? 'Base do grupo' : '',
          description: isCenter ? 'Ponto inicial da nova campanha.' : '',
        };
      });

      const created: HexMapData = {
        version: 1,
        slug: slug || 'novo-mapa',
        title: newTitle.trim(),
        subtitle: newSubtitle.trim() || 'Campanha de RPG',
        hexScaleKm: newScaleKm,
        radius: newRadius,
        atmosphere: newAtmosphere,
        partyHex: { q: 0, r: 0 },
        hexes,
      };

      await onReplaceMap(created, created.slug);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar mapa');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
      style={{ background: 'var(--ui-backdrop)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ui-panel-strong animate-ui-modal max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-[18px] font-bold tracking-[-0.02em]">
              Mapas e campanhas
            </h2>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--ui-muted)' }}>
              Edite os dados deste mapa, importe regiões geradas por script ou comece um novo.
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

        {error && (
          <div
            className="mt-4 rounded-xl px-3 py-2.5 text-[13px]"
            style={{
              background: 'var(--ui-danger-bg)',
              border: '1px solid var(--ui-danger-border)',
              color: 'var(--ui-danger-text)',
            }}
          >
            {error}
          </div>
        )}

        <div className="ui-divider my-5 h-px w-full" />

        {/* Seção 1: Mapa Atual (sem card aninhado) */}
        <section className="space-y-3.5">
          <h3 className="text-[14px] font-semibold">Mapa atual</h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[13px]" style={{ color: 'var(--ui-muted)' }}>
                Título
              </label>
              <input
                type="text"
                value={map.title}
                onChange={(e) => onUpdateMeta({ title: e.target.value })}
                className="ui-input w-full rounded-xl px-3 py-2 text-[14px]"
                placeholder="Título do mapa"
              />
            </div>
            <div>
              <label className="mb-1 block text-[13px]" style={{ color: 'var(--ui-muted)' }}>
                Subtítulo
              </label>
              <input
                type="text"
                value={map.subtitle}
                onChange={(e) => onUpdateMeta({ subtitle: e.target.value })}
                className="ui-input w-full rounded-xl px-3 py-2 text-[14px]"
                placeholder="Subtítulo ou época"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="ui-btn-accent inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold"
            >
              <Upload className="h-4 w-4" /> Importar JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />

            <button
              type="button"
              onClick={handleExport}
              className="ui-btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-medium"
              style={{ border: '1px solid var(--ui-border)' }}
            >
              <Download className="h-4 w-4" /> Exportar JSON
            </button>

            <button
              type="button"
              onClick={() => {
                onResetVosges();
                onClose();
              }}
              className="ui-btn-ghost inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[13px] font-medium"
              style={{ color: 'var(--ui-muted)' }}
            >
              <RotateCcw className="h-4 w-4" /> Restaurar Vosges
            </button>
          </div>
        </section>

        <div className="ui-divider my-5 h-px w-full" />

        {/* Seção 2: Criar Novo Mapa (sem card aninhado) */}
        <section className="space-y-3.5">
          <h3 className="text-[14px] font-semibold">Criar novo mapa em branco</h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[13px]" style={{ color: 'var(--ui-muted)' }}>
                Nome da região
              </label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ex: Vale do Reno"
                className="ui-input w-full rounded-xl px-3 py-2 text-[14px]"
              />
            </div>
            <div>
              <label className="mb-1 block text-[13px]" style={{ color: 'var(--ui-muted)' }}>
                Campanha
              </label>
              <input
                type="text"
                value={newSubtitle}
                onChange={(e) => setNewSubtitle(e.target.value)}
                placeholder="Subtítulo"
                className="ui-input w-full rounded-xl px-3 py-2 text-[14px]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="block text-[13px] tabular-nums" style={{ color: 'var(--ui-muted)' }}>
                Raio ({newRadius} anéis)
              </span>
              <input
                type="number"
                min={2}
                max={7}
                value={newRadius}
                onChange={(e) => setNewRadius(Math.min(7, Math.max(2, Number(e.target.value))))}
                className="ui-input w-full rounded-xl px-3 py-2 text-[14px] tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[13px]" style={{ color: 'var(--ui-muted)' }}>
                Escala (km/hex)
              </span>
              <input
                type="number"
                min={1}
                max={50}
                value={newScaleKm}
                onChange={(e) => setNewScaleKm(Math.max(1, Number(e.target.value)))}
                className="ui-input w-full rounded-xl px-3 py-2 text-[14px] tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[13px]" style={{ color: 'var(--ui-muted)' }}>
                Atmosfera
              </span>
              <select
                value={newAtmosphere}
                onChange={(e) => setNewAtmosphere(e.target.value as AtmospherePreset)}
                className="ui-input w-full rounded-xl px-3 py-2 text-[14px]"
              >
                <option value="sunny">Sol</option>
                <option value="yule">Yule</option>
                <option value="twilight">Crepúsculo</option>
              </select>
            </label>
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={handleCreateBlank}
              disabled={busy}
              className="ui-btn-accent inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[13px] font-semibold"
            >
              <Plus className="h-4 w-4" /> Criar mapa novo
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
