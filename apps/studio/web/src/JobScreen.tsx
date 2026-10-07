import { useEffect, useState } from 'react';
import type { JobView } from './types';
import Journal from './Journal';
import Recap from './Recap';
import Ticker from './Ticker';

export default function JobScreen({ id, onReset }: { id: string; onReset: () => void }) {
  const [job, setJob] = useState<JobView>();
  const [error, setError] = useState('');

  useEffect(() => {
    const es = new EventSource(`/api/jobs/${id}/events`);
    const parse = (e: MessageEvent) => JSON.parse(e.data);
    es.addEventListener('snapshot', (e) => setJob(parse(e).job));
    es.addEventListener('steps', (e) => setJob((j) => j && { ...j, steps: parse(e).steps }));
    es.addEventListener('end', (e) => (setJob(parse(e).job), es.close()));
    es.onerror = () => {
      // Un job inconnu (expiré, autre compte) renvoie 404 : EventSource ne le distingue pas d'une coupure.
      fetch(`/api/jobs/${id}`).then((r) => {
        if (r.status === 404) (setError('Cette génération est introuvable ou a expiré.'), es.close());
      });
    };
    return () => es.close();
  }, [id]);

  if (error)
    return (
      <section className="job">
        <h1>Introuvable</h1>
        <p className="error">{error}</p>
        <button className="btn" onClick={onReset}>Nouvelle génération</button>
      </section>
    );
  if (!job) return null;
  if (job.status === 'done' && job.result) return <Recap job={job} onReset={onReset} />;

  if (job.status === 'error')
    return (
      <section className="job">
        <h1>La génération a échoué</h1>
        <p className="error">{job.error}</p>
        <Journal log={job.log} open />
        <button className="btn" onClick={() => (location.hash = `#/edit/${job.id}`)}>Modifier et relancer</button>
        <button className="btn ghost" onClick={onReset}>Revenir au formulaire</button>
      </section>
    );

  const total = job.steps.length;
  const done = job.steps.filter((s) => s.state === 'done').length;
  const current = job.steps.findIndex((s) => s.state === 'running');
  const queued = job.status === 'queued';

  return (
    <section className="job live">
      <span className="tag">{queued ? 'EN ATTENTE' : 'GÉNÉRATION EN COURS'}</span>
      <h1>
        Génération de « <em>{job.title}</em> »
      </h1>
      <p className="lead">La vidéo peut prendre plusieurs minutes. Vous pouvez recharger la page : la génération se poursuit automatiquement.</p>

      <div className="panel">
        <div className="meter-head">
          <div>
            <b>Avancement global</b>
            <small>{queued ? 'En attente d’un créneau de génération' : current >= 0 ? `Étape ${current + 1} sur ${total} en cours` : `${done} étapes sur ${total} terminées`}</small>
          </div>
          <strong>
            <Ticker value={total ? (done / total) * 100 : 0} />%
          </strong>
        </div>
        <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
          <i style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </div>
        <ol className="stages">
          {job.steps.map((s, i) => (
            <li key={s.id} className={s.state}>
              <span className="mark">{s.state === 'done' ? '✓' : s.state === 'todo' ? i + 1 : ''}</span>
              <span>{s.label}</span>
              <span className="state">{s.state === 'done' ? 'Terminé' : s.state === 'running' ? 'En cours' : 'En attente'}</span>
            </li>
          ))}
        </ol>
      </div>
      <button className="btn ghost" onClick={onReset}>Retour au formulaire</button>
    </section>
  );
}
