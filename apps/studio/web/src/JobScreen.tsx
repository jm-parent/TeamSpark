import { useEffect, useState } from 'react';
import type { JobView } from './types';
import Journal from './Journal';
import Recap from './Recap';

export default function JobScreen({ id, onReset }: { id: string; onReset: () => void }) {
  const [job, setJob] = useState<JobView>();
  const [error, setError] = useState('');

  useEffect(() => {
    const es = new EventSource(`/api/jobs/${id}/events`);
    const parse = (e: MessageEvent) => JSON.parse(e.data);
    es.addEventListener('snapshot', (e) => setJob(parse(e).job));
    es.addEventListener('steps', (e) => setJob((j) => j && { ...j, steps: parse(e).steps }));
    es.addEventListener('log', (e) => setJob((j) => j && { ...j, log: [...j.log, parse(e).text].slice(-50) }));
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
      <section className="card center">
        <p className="error">{error}</p>
        <button className="btn" onClick={onReset}>Nouvelle génération</button>
      </section>
    );
  if (!job) return null;
  if (job.status === 'done' && job.result) return <Recap job={job} onReset={onReset} />;

  if (job.status === 'error')
    return (
      <section className="card center">
        <h2>La génération a échoué</h2>
        <p className="error">{job.error}</p>
        <Journal log={job.log} open />
        <button className="btn" onClick={onReset}>Revenir au formulaire</button>
      </section>
    );

  return (
    <section className="card">
      <h2>Génération de « {job.title} »</h2>
      <p className="hint">{job.status === 'queued' ? 'En attente d’un créneau de génération…' : 'La vidéo peut prendre plusieurs minutes. Vous pouvez recharger la page.'}</p>
      <ol className="steps">
        {job.steps.map((s) => (
          <li key={s.id} className={s.state}>
            {s.state === 'done' ? '✓' : s.state === 'running' ? '…' : '·'} {s.label}
          </li>
        ))}
      </ol>
      <pre className="log">{job.log.slice(-8).join('\n')}</pre>
    </section>
  );
}
