import { useState } from 'react';
import { Check, CloudUpload, Copy, ExternalLink, X } from 'lucide-react';
import { buildMapLinks, isSupabaseConfigured } from '../../lib/storage';
import type { SyncMode } from '../../types/map';

interface ShareModalProps {
  slug: string;
  gmSecret: string | null;
  syncMode: SyncMode;
  onPublishToCloud: () => Promise<void>;
  onClose: () => void;
}

export function ShareModal({
  slug,
  gmSecret,
  syncMode,
  onPublishToCloud,
  onClose,
}: ShareModalProps) {
  const [copied, setCopied] = useState<'player' | 'gm' | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { playerUrl, gmUrl } = buildMapLinks(slug, gmSecret, syncMode);

  const copy = async (text: string, kind: 'player' | 'gm') => {
    await navigator.clipboard.writeText(text);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1800);
  };

  const handlePublish = async () => {
    setPublishing(true);
    setError(null);
    try {
      await onPublishToCloud();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao publicar no Supabase');
    } finally {
      setPublishing(false);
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
      <div className="ui-panel-strong animate-ui-modal w-full max-w-lg rounded-2xl p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-[18px] font-bold tracking-[-0.02em]">
              Links do mapa
            </h2>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--ui-muted)' }}>
              {syncMode === 'supabase'
                ? 'Sincronização online ativa via Supabase Realtime.'
                : 'Modo local ativo: sincroniza entre abas deste navegador.'}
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

        {syncMode === 'local' && (
          <>
            <div className="ui-divider my-4 h-px w-full" />
            {isSupabaseConfigured ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-[44ch] text-[13px] leading-relaxed" style={{ color: 'var(--ui-muted)' }}>
                  Este mapa ainda está salvo só neste navegador. Publique no Supabase para os jogadores acessarem de qualquer dispositivo.
                </p>
                <button
                  type="button"
                  onClick={handlePublish}
                  disabled={publishing}
                  className="ui-btn-accent inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold"
                >
                  <CloudUpload className="h-4 w-4" />
                  {publishing ? 'Publicando...' : 'Publicar online'}
                </button>
              </div>
            ) : (
              <p className="text-[13px] leading-relaxed" style={{ color: 'var(--ui-muted)' }}>
                Abra o link dos jogadores em outra aba para testar a sincronização ao vivo agora. Para multiplayer em outros dispositivos, configure o Supabase conforme o README.md.
              </p>
            )}
          </>
        )}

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

        <div className="ui-divider my-4 h-px w-full" />

        <div className="space-y-4">
          {/* Link dos Jogadores */}
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold">
              Link dos jogadores (sem spoilers, sem login)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={playerUrl}
                className="ui-input min-w-0 flex-1 rounded-xl px-3 py-2 text-[13px]"
              />
              <button
                type="button"
                onClick={() => copy(playerUrl, 'player')}
                className="ui-btn-accent inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold"
              >
                {copied === 'player' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied === 'player' ? 'Copiado' : 'Copiar'}
              </button>
              <a
                href={playerUrl}
                target="_blank"
                rel="noreferrer"
                className="ui-btn-ghost inline-flex shrink-0 items-center justify-center rounded-xl px-2.5 py-2"
                style={{ border: '1px solid var(--ui-border)' }}
                title="Abrir em nova aba"
                aria-label="Abrir link dos jogadores em nova aba"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </div>

          {/* Link Secreto do Mestre */}
          <div>
            <label className="mb-1.5 block text-[13px] font-semibold">
              Link secreto do mestre (guarde no seu Obsidian)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={gmUrl}
                className="ui-input min-w-0 flex-1 rounded-xl px-3 py-2 text-[13px]"
              />
              <button
                type="button"
                onClick={() => copy(gmUrl, 'gm')}
                className="ui-btn-ghost inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-medium"
                style={{ border: '1px solid var(--ui-border)' }}
              >
                {copied === 'gm' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied === 'gm' ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
