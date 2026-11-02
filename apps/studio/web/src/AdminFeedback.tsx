import { useEffect, useState } from 'react';
import { Button } from '@sparks/ui/Button';

type Item = { id: string; at: number; login: string; type: 'bug' | 'idee' | 'autre'; text: string; context: { page: string; step: string; version: string; jobId: string; lastError: string; userAgent: string } };

const TYPE_LABELS = { bug: 'Problème', idee: 'Idée', autre: 'Autre' };
const when = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

// Signalements envoyés depuis le menu de Sparky ; réservé aux administrateurs.
export default function AdminFeedback({ onBack }: { onBack: () => void }) {
  const [items, setItems] = useState<Item[]>();
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/admin/feedback')
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json().catch(() => ({}))).error ?? 'Erreur inattendue.'))))
      .then(setItems)
      .catch((e: Error) => setError(e.message));
  }, []);

  const remove = async (id: string) => {
    const r = await fetch(`/api/admin/feedback/${id}`, { method: 'DELETE' });
    if (r.ok) setItems((list) => list?.filter((i) => i.id !== id));
    else setError('Suppression impossible, réessayez.');
  };

  return (
    <section className="dash">
      <header className="dash-head">
        <div>
          <h2>Signalements</h2>
          <p>Messages envoyés par les utilisateurs depuis Sparky. Supprimez-les une fois traités.</p>
        </div>
        <Button type="button" appearance="ghost" onClick={onBack}>Retour</Button>
      </header>
      {error && <p className="note" role="alert">{error}</p>}
      {!items && !error && <p className="note">Chargement…</p>}
      {items && !items.length && <p className="note">Aucun signalement.</p>}
      <div className="dash-stack">
        {items?.map((i, k) => (
          <article key={i.id} className={`dash-card feedback-item ${i.type}`} style={{ '--i': Math.min(k, 8) } as React.CSSProperties}>
            <header>
              <h3>
                <span className="feedback-badge">{TYPE_LABELS[i.type]}</span> {i.login}
              </h3>
              <p>{when.format(i.at)}</p>
            </header>
            <p className="feedback-body">{i.text}</p>
            <ul className="feedback-ctx">
              {i.context.page && <li>Page <code>{i.context.page}</code></li>}
              {i.context.step && <li>Étape <code>{i.context.step}</code></li>}
              {i.context.jobId && <li>Génération <code>{i.context.jobId}</code></li>}
              {i.context.version && <li>Version <code>{i.context.version}</code></li>}
              {i.context.lastError && <li className="err">Erreur : {i.context.lastError}</li>}
              {i.context.userAgent && <li className="ua">{i.context.userAgent}</li>}
            </ul>
            <div><Button type="button" appearance="ghost" onClick={() => remove(i.id)}>Marquer comme traité</Button></div>
          </article>
        ))}
      </div>
    </section>
  );
}
