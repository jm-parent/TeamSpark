import { useEffect, useRef, useState } from 'react';
import { FLOW_NAMES } from './ChoiceScreen';
import { duration, eur } from './format';
import { Button } from '@sparks/ui/Button';
import { Input } from '@sparks/ui/Input';

type Item = {
  id: string;
  kind: 'video' | 'analyze';
  status: 'draft' | 'queued' | 'running' | 'done' | 'error';
  title: string;
  createdAt: number;
  updatedAt: number;
  expiresAt: number | null;
  partial?: boolean;
  hasResult?: boolean;
  videoSeconds?: number;
  durationMs?: number;
  costEur?: number | null;
  flow?: keyof typeof FLOW_NAMES;
  step?: string;
};

const when = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const STEPS: Record<string, string> = { repo: 'Dépôt', deck: 'Présentation', folder: 'Dossier', tour: 'Visite', review: 'Revue', essential: 'Essentiel', media: 'Médias', style: 'Style & durée', recap: 'Récapitulatif' };
const statusOf = (i: Item) =>
  i.status === 'draft' ? ['Brouillon', 'info']
  : i.status === 'running' ? ['En cours', 'info']
  : i.status === 'queued' ? ['En attente', 'info']
  : i.status === 'done' ? ['Terminée', 'ok']
  : i.hasResult ? ['Partielle', 'warn']
  : ['Échec', 'ko'];
const expiresIn = (at: number) => {
  const days = Math.ceil((at - Date.now()) / 86_400_000);
  return days <= 1 ? "expire aujourd'hui" : `expire dans ${days} j`;
};
const details = (i: Item) =>
  i.status === 'draft'
    ? `${i.flow ? `${FLOW_NAMES[i.flow]} · ` : ''}étape « ${STEPS[i.step ?? ''] ?? 'Début'} » · modifié ${when.format(i.updatedAt)}`
    : i.status === 'running' || i.status === 'queued'
      ? `${i.step ?? 'Démarrage'} · lancé ${when.format(i.createdAt)}`
      : `${when.format(i.createdAt)} · durée ${duration(i.durationMs)}${i.videoSeconds ? ` · vidéo ${Math.round(i.videoSeconds)} s` : ''}${i.costEur != null ? ` · ≈ ${eur(i.costEur)}` : ''}`;
// Lien principal de la ligne : reprendre le formulaire, rejoindre le suivi, ou rouvrir le récap.
const openOf = (i: Item) =>
  i.status === 'draft' ? ['Reprendre', `#/resume/${i.id}`]
  : i.status === 'running' || i.status === 'queued' ? ['Rejoindre', `#/job/${i.id}`]
  : i.kind === 'video' ? ['Ouvrir', `#/job/${i.id}`]
  : undefined;

// Sessions : brouillons à reprendre, générations en cours à rejoindre, générations des 7 derniers jours à rouvrir.
export default function History({ onBack }: { onBack: () => void }) {
  const [items, setItems] = useState<Item[]>();
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; value: string }>();
  // Une seule fin par édition : Entrée puis perte de focus, ou Échap puis démontage, ne doivent pas enregistrer deux fois.
  const settled = useRef(false);

  const load = () =>
    fetch('/api/history')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((list: Item[]) => (setItems(list), setError('')))
      .catch(() => setError("L'historique est indisponible pour le moment."));
  useEffect(() => void load(), []);
  const live = items?.some((i) => i.status === 'running' || i.status === 'queued');
  useEffect(() => {
    if (!live) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [live]);

  const remove = async (id: string) => {
    setBusy(true);
    try {
      const r = await fetch(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!r.ok) throw new Error();
      setItems((list) => list?.filter((i) => i.id !== id));
      setConfirm(undefined);
    } catch {
      setError('Suppression impossible, réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const renamable = (i: Item) => i.status !== 'running' && i.status !== 'queued';
  const startEdit = (i: Item) => {
    settled.current = false;
    setEditing({ id: i.id, value: i.title });
  };
  const finish = (i: Item, value: string, save: boolean) => {
    if (settled.current) return;
    settled.current = true;
    setEditing(undefined);
    const title = value.trim();
    if (save && title && title !== i.title) void rename(i.id, title);
  };
  const rename = async (id: string, title: string) => {
    try {
      const r = await fetch(`/api/history/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(body.error || 'Renommage impossible, réessayez.');
      setItems((list) => list?.map((x) => (x.id === id ? { ...x, title } : x)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Renommage impossible, réessayez.');
    }
  };

  return (
    <section className="card history">
      <h2>Historique des sessions</h2>
      <p className="note">Brouillons à reprendre, générations en cours à rejoindre, générations terminées à rouvrir (vidéo, fiche, zip, paramètres). Une session est supprimée automatiquement 7 jours après sa dernière activité.</p>
      {error && <p className="note" role="alert">{error}</p>}
      {items && !items.length && <p className="note">Aucune session pour le moment.</p>}
      <ul className="hist-list">
        {items?.map((i) => {
          const [label, tone] = statusOf(i);
          const open = openOf(i);
          return (
            <li key={i.id} className="hist-item">
              <div className="hist-main">
                {editing?.id === i.id ? (
                  <Input
                    className="hist-title-input"
                    aria-label="Nom de la session"
                    value={editing.value}
                    maxLength={80}
                    autoFocus
                    onChange={(e) => setEditing({ id: i.id, value: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') finish(i, editing.value, true);
                      else if (e.key === 'Escape') finish(i, editing.value, false);
                    }}
                    onBlur={() => finish(i, editing.value, true)}
                  />
                ) : (
                  <b
                    onDoubleClick={() => renamable(i) && startEdit(i)}
                    title={renamable(i) ? 'Double-cliquez pour renommer' : undefined}
                  >
                    {i.title || 'Sans titre'}
                  </b>
                )}
                <span className="hist-badges">
                  <span className="badge">{i.status === 'draft' ? 'Formulaire' : i.kind === 'video' ? 'Vidéo' : 'Analyse'}</span>
                  <span className={`badge ${tone}`}>{label}</span>
                </span>
                <small>
                  {details(i)}
                  {i.expiresAt ? ` · ${expiresIn(i.expiresAt)}` : ''}
                </small>
              </div>
              <div className="hist-actions">
                {open && <a className="btn" href={open[1]}>{open[0]}</a>}
                {i.status === 'running' || i.status === 'queued' ? null : confirm === i.id ? (
                  <>
                    <Button type="button" appearance="ghost" disabled={busy} onClick={() => remove(i.id)}>Confirmer</Button>
                    <button type="button" className="link" onClick={() => setConfirm(undefined)}>Annuler</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="link" onClick={() => startEdit(i)}>Renommer</button>
                    <button type="button" className="link" onClick={() => setConfirm(i.id)}>Supprimer</button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <Button type="button" appearance="ghost" onClick={onBack}>Retour</Button>
    </section>
  );
}
