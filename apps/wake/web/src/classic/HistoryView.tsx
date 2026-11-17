import { useEffect, useRef, useState } from 'react';
import { deleteHistory, fetchHistory, renameHistory, sourceUrl, type HistoryItem } from '../api';

// Miroir de TITLE_MAX (server/jobs.mjs).
const TITLE_MAX = 80;
// Rafraîchit la liste tant qu'une génération tourne, pour que son statut suive.
const POLL_MS = 5000;

const STATUS: Record<HistoryItem['status'], [string, string]> = {
  queued: ['En attente', ''],
  running: ['En cours', ''],
  done: ['Terminée', 'ok'],
  error: ['Échec', 'ko'],
};

const isLive = (i: HistoryItem) => i.status === 'queued' || i.status === 'running';
const when = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const expiresIn = (at: number) => {
  const days = Math.ceil((at - Date.now()) / 86_400_000);
  return days <= 1 ? "expire aujourd'hui" : `expire dans ${days} j`;
};

export function HistoryView({ onOpen, onBack }: { onOpen: (id: string) => Promise<void>; onBack: () => void }) {
  const [items, setItems] = useState<HistoryItem[]>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  // Échap annule le renommage : le blur qui suit ne doit pas l'enregistrer.
  const cancelRename = useRef(false);

  const load = () =>
    fetchHistory()
      .then((list) => {
        setItems(list);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    load();
  }, []);

  const live = items?.some(isLive) ?? false;
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(timer);
  }, [live]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // En cas de succès, la vue est remplacée : on ne relâche pas le verrou.
  const open = async (id: string) => {
    setBusy(true);
    try {
      await onOpen(id);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const finishRename = () => {
    const cancelled = cancelRename.current;
    cancelRename.current = false;
    const current = editing;
    setEditing(null);
    if (cancelled || !current) return;
    const title = current.value.trim();
    if (title && title !== items?.find((i) => i.id === current.id)?.title) void run(() => renameHistory(current.id, title));
  };

  return (
    <div className="stats history">
      <header className="stats-head">
        <div>
          <h1>Historique</h1>
          <p className="subtitle">
            Rejoignez une génération en cours ou rouvrez une photo animée. Chaque session est conservée 7 jours après sa fin.
          </p>
        </div>
        <button type="button" onClick={onBack}>
          Retour à Wake
        </button>
      </header>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {items === undefined && !error && <p className="stats-note">Chargement…</p>}
      {items?.length === 0 && <p className="stats-note">Aucune génération pour l’instant.</p>}

      <ul className="history-list">
        {items?.map((i) => {
          const [label, tone] = STATUS[i.status];
          return (
            <li key={i.id} className="history-item">
              {i.kind === 'video' ? (
                <span className="choix-thumb video-thumb" aria-hidden="true">MP4</span>
              ) : (
                <img src={sourceUrl(i.id)} alt="" className="choix-thumb" loading="lazy" />
              )}
              <div className="history-main">
                {editing?.id === i.id ? (
                  <input
                    className="history-rename"
                    aria-label="Titre"
                    autoFocus
                    maxLength={TITLE_MAX}
                    value={editing.value}
                    onChange={(e) => setEditing({ id: i.id, value: e.target.value })}
                    onBlur={finishRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') {
                        cancelRename.current = true;
                        e.currentTarget.blur();
                      }
                    }}
                  />
                ) : (
                  <strong className="history-title">{i.title}</strong>
                )}
                <span className="history-meta">
                  <span className={`badge ${tone}`}>{label}</span>
                  {[i.kind === 'video' ? 'Vidéo' : (i.style?.name ?? 'Sans style'), when.format(i.createdAt), i.expiresAt ? expiresIn(i.expiresAt) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </div>
              <div className="history-actions">
                <button type="button" className="primary" disabled={busy} onClick={() => open(i.id)}>
                  {isLive(i) ? 'Rejoindre' : 'Ouvrir'}
                </button>
                {!isLive(i) && confirming !== i.id && (
                  <>
                    <button type="button" disabled={busy} onClick={() => (setConfirming(null), setEditing({ id: i.id, value: i.title }))}>
                      Renommer
                    </button>
                    <button type="button" disabled={busy} onClick={() => setConfirming(i.id)}>
                      Supprimer
                    </button>
                  </>
                )}
                {confirming === i.id && (
                  <>
                    <button
                      type="button"
                      className="danger"
                      disabled={busy}
                      onClick={() => run(() => deleteHistory(i.id)).then(() => setConfirming(null))}
                    >
                      Confirmer
                    </button>
                    <button type="button" disabled={busy} onClick={() => setConfirming(null)}>
                      Annuler
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

