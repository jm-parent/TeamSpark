import { useEffect, useRef, useState } from 'react';
import { deleteHistory, errorMessage, getHistory, type HistoryItem, renameHistory } from '../api.ts';
import { Button } from '@sparks/ui/Button';
import { Input } from '@sparks/ui/Input';
import { useNotify } from '../notify.tsx';

// Miroir de TITLE_MAX (server/sessions.mjs).
const TITLE_MAX = 80;
// Rafraîchit la liste tant qu'une génération tourne, pour que son statut suive.
const POLL_MS = 5000;

const STATUS_LABEL: Record<string, string> = {
  queued: 'En attente',
  running: 'En cours',
  done: 'Terminée',
  error: 'Échec',
  cancelled: 'Annulée',
};

const ACTION_LABEL: Record<HistoryItem['kind'], string> = {
  draft: 'Reprendre',
  job: 'Rejoindre',
  archive: 'Ouvrir',
};

const isLive = (i: HistoryItem) => i.kind === 'job' && (i.status === 'queued' || i.status === 'running');

// Une génération en cours ne se renomme ni ne se supprime : il faut l'annuler d'abord.
const canEdit = (i: HistoryItem) => i.kind !== 'job';

function badgeOf(i: HistoryItem) {
  if (i.kind === 'draft') return { label: 'Brouillon', tone: '' };
  const tone = i.status === 'done' ? 'badge-ok' : i.status === 'error' ? 'badge-danger' : '';
  return { label: STATUS_LABEL[i.status ?? ''] ?? '', tone };
}

type Props = {
  onBack: () => void;
  onOpen: (item: HistoryItem) => Promise<void>;
};

export function HistoryScreen({ onBack, onOpen }: Props) {
  const [items, setItems] = useState<HistoryItem[]>();
  const [error, setError] = useState<string | null>(null);
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  // Échap annule le renommage : le blur qui suit ne doit pas l'enregistrer.
  const cancelRename = useRef(false);

  const load = () =>
    getHistory()
      .then(({ items }) => {
        setItems(items);
        setError(null);
      })
      .catch((e) => setError(errorMessage(e)));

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
      notify('error', errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // En cas de succès, l'écran est remplacé : on ne relâche pas le verrou.
  const open = async (item: HistoryItem) => {
    setBusy(true);
    try {
      await onOpen(item);
    } catch (e) {
      notify('error', errorMessage(e));
      setBusy(false);
    }
  };

  const startRename = (i: HistoryItem) => {
    setConfirming(null);
    setEditing({ id: i.id, value: i.title });
  };

  const finishRename = () => {
    const cancelled = cancelRename.current;
    cancelRename.current = false;
    const current = editing;
    setEditing(null);
    if (cancelled || !current) return;
    const title = current.value.trim();
    const before = items?.find((i) => i.id === current.id)?.title;
    if (title === '' || title === before) return;
    void run(() => renameHistory(current.id, title));
  };

  const remove = async (id: string) => {
    await run(() => deleteHistory(id));
    setConfirming(null);
  };

  return (
    <section className="panel history">
      <h2>Historique</h2>
      <p className="muted small">Brouillons et générations sont conservés 7 jours après leur dernière modification.</p>

      {error && <p className="alert" role="alert">{error}</p>}
      {items === undefined && !error && <p className="muted">Chargement…</p>}
      {items?.length === 0 && <p className="muted">Aucune session pour l’instant.</p>}

      <ul className="history-list">
        {items?.map((i) => {
          const { label, tone } = badgeOf(i);
          return (
            <li key={`${i.kind}-${i.id}`} className="history-item">
              <div className="history-main">
                {editing && editing.id === i.id ? (
                  <Input
                    className="history-rename"
                    aria-label="Titre"
                    autoFocus
                    maxLength={TITLE_MAX}
                    value={editing.value}
                    onChange={(e) => setEditing({ id: editing.id, value: e.target.value })}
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
                  <span className="history-title" onDoubleClick={() => canEdit(i) && startRename(i)}>
                    {i.title}
                  </span>
                )}
                <span className="history-meta small muted">
                  <span className={`badge ${tone}`}>{label}</span>
                  {i.at && (
                    <time dateTime={i.at}>{new Date(i.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</time>
                  )}
                </span>
              </div>

              <div className="history-actions">
                <Button disabled={busy} onClick={() => open(i)}>
                  {ACTION_LABEL[i.kind]}
                </Button>
                {canEdit(i) && confirming !== i.id && (
                  <>
                    <Button appearance="secondary" disabled={busy} onClick={() => startRename(i)}>
                      Renommer
                    </Button>
                    <Button appearance="secondary" className="danger" disabled={busy} onClick={() => setConfirming(i.id)}>
                      Supprimer
                    </Button>
                  </>
                )}
                {confirming === i.id && (
                  <>
                    <Button appearance="secondary" className="danger" disabled={busy} onClick={() => remove(i.id)}>
                      Confirmer
                    </Button>
                    <Button appearance="secondary" disabled={busy} onClick={() => setConfirming(null)}>
                      Annuler
                    </Button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="actions">
        <Button appearance="secondary" onClick={onBack}>
          ← Retour
        </Button>
      </div>
    </section>
  );
}
