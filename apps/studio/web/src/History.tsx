import { useEffect, useState } from 'react';
import { duration, eur } from './format';

type Item = {
  id: string;
  kind: 'video' | 'analyze';
  status: 'done' | 'error';
  title: string;
  createdAt: number;
  expiresAt: number;
  partial: boolean;
  hasResult: boolean;
  videoSeconds?: number;
  durationMs?: number;
  costEur: number | null;
};

const when = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const statusOf = (i: Item) => (i.status === 'done' ? ['Terminée', 'ok'] : i.hasResult ? ['Partielle', 'warn'] : ['Échec', 'ko']);
const expiresIn = (at: number) => {
  const days = Math.ceil((at - Date.now()) / 86_400_000);
  return days <= 1 ? "expire aujourd'hui" : `expire dans ${days} j`;
};

// Générations des 7 derniers jours : chaque session se rouvre (récap, zip, « Modifier et relancer ») ou se supprime.
export default function History({ onBack }: { onBack: () => void }) {
  const [items, setItems] = useState<Item[]>();
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<string>();
  const [busy, setBusy] = useState(false);

  const load = () =>
    fetch('/api/history')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((list: Item[]) => (setItems(list), setError('')))
      .catch(() => setError("L'historique est indisponible pour le moment."));
  useEffect(() => void load(), []);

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

  return (
    <section className="card history">
      <h2>Historique des sessions</h2>
      <p className="note">Vos générations sont conservées 7 jours : vidéo, fiche, zip et paramètres. Passé ce délai elles sont supprimées automatiquement.</p>
      {error && <p className="note" role="alert">{error}</p>}
      {items && !items.length && <p className="note">Aucune session pour le moment.</p>}
      <ul className="hist-list">
        {items?.map((i) => {
          const [label, tone] = statusOf(i);
          return (
            <li key={i.id} className="hist-item">
              <div className="hist-main">
                <b>{i.title || 'Sans titre'}</b>
                <span className="hist-badges">
                  <span className="badge">{i.kind === 'video' ? 'Vidéo' : 'Analyse'}</span>
                  <span className={`badge ${tone}`}>{label}</span>
                </span>
                <small>
                  {when.format(i.createdAt)} · durée {duration(i.durationMs)}
                  {i.videoSeconds ? ` · vidéo ${Math.round(i.videoSeconds)} s` : ''}
                  {i.costEur != null ? ` · ≈ ${eur(i.costEur)}` : ''} · {expiresIn(i.expiresAt)}
                </small>
              </div>
              <div className="hist-actions">
                {i.kind === 'video' && <a className="btn" href={`#/job/${i.id}`}>Ouvrir</a>}
                {confirm === i.id ? (
                  <>
                    <button type="button" className="btn ghost" disabled={busy} onClick={() => remove(i.id)}>Confirmer</button>
                    <button type="button" className="link" onClick={() => setConfirm(undefined)}>Annuler</button>
                  </>
                ) : (
                  <button type="button" className="link" onClick={() => setConfirm(i.id)}>Supprimer</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn ghost" onClick={onBack}>Retour</button>
    </section>
  );
}
