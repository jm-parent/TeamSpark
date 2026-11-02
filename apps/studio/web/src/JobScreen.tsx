import { useEffect, useRef, useState } from 'react';
import type { JobView, Step } from './types';
import Err from './Err';
import Journal from './Journal';
import Recap from './Recap';
import { sparkyReact, sparkySay, useSparkyBusy, useSparkyStep } from './sparkyStore';
import { refreshAfterJob } from './achievementsStore';
import Ticker from './Ticker';
import { Button } from '@sparks/ui/Button';

// Suit le bas du journal tant que l'utilisateur n'a pas remonté la page.
function StepLog({ lines, follow }: { lines: string[]; follow: boolean }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && follow && el.scrollHeight - el.scrollTop - el.clientHeight < 60) el.scrollTop = el.scrollHeight;
  }, [lines.length, follow]);
  return <pre ref={ref} className="log step-log">{lines.length ? lines.join('\n') : 'Aucune trace pour cette étape.'}</pre>;
}

const duration = (s: Step, now: number) => {
  if (!s.startedAt) return '';
  const sec = Math.max(0, Math.round(((s.endedAt ?? now) - s.startedAt) / 1000));
  return sec >= 60 ? `${Math.floor(sec / 60)} min ${String(sec % 60).padStart(2, '0')} s` : `${sec} s`;
};

const STATE_LABEL = { done: 'Terminé', running: 'En cours', error: 'Échec', todo: 'En attente' };

function StepList({ steps }: { steps: Step[] }) {
  const [now, setNow] = useState(Date.now());
  const running = steps.some((s) => s.state === 'running');
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  return (
    <ol className="stages">
      {steps.map((s, i) => (
        <li key={s.id} className={s.state}>
          <details open={s.state === 'error'}>
            <summary>
              <span className="mark">{s.state === 'done' ? '✓' : s.state === 'error' ? '!' : s.state === 'todo' ? i + 1 : ''}</span>
              <span>{s.label}</span>
              <span className="state">{[STATE_LABEL[s.state], duration(s, now)].filter(Boolean).join(' · ')}</span>
              <span className="count">{s.log.length ? `${s.log.length} lignes` : ''}</span>
            </summary>
            <StepLog lines={s.log} follow={s.state === 'running'} />
          </details>
        </li>
      ))}
    </ol>
  );
}

export default function JobScreen({ id, onReset }: { id: string; onReset: () => void }) {
  const [job, setJob] = useState<JobView>();
  const [error, setError] = useState('');

  useEffect(() => {
    const es = new EventSource(`/api/jobs/${id}/events`);
    const parse = (e: MessageEvent) => JSON.parse(e.data);
    es.addEventListener('snapshot', (e) => setJob(parse(e).job));
    es.addEventListener('steps', (e) => setJob((j) => j && { ...j, steps: parse(e).steps }));
    es.addEventListener('log', (e) => {
      const { step, text } = parse(e);
      setJob((j) => j && { ...j, steps: j.steps.map((s) => (s.id === step ? { ...s, log: [...s.log, text].slice(-150) } : s)) });
    });
    es.addEventListener('end', (e) => (setJob(parse(e).job), es.close()));
    es.onerror = () => {
      // Un job inconnu (expiré, autre compte) renvoie 404 : EventSource ne le distingue pas d'une coupure.
      fetch(`/api/jobs/${id}`).then((r) => {
        if (r.status === 404) (setError('Cette génération est introuvable ou a expiré.'), es.close());
      });
    };
    return () => es.close();
  }, [id]);

  const running = !!job && (job.status === 'queued' || job.status === 'running');
  useSparkyStep('job', []);
  const stepLabel = job?.steps.find((s) => s.state === 'running')?.label;
  useSparkyBusy(running, {
    quoi: stepLabel ? `Je génère votre vidéo (étape en cours : ${stepLabel})` : 'Je génère votre vidéo',
    pourquoi: 'pour vous la livrer ; cela prend quelques minutes et je vous préviens quand elle est prête',
  });
  const wasRunning = useRef(false);
  useEffect(() => {
    if (job?.status === 'done') (sparkySay('La vidéo est prête !', 'hint'), sparkyReact('success'), refreshAfterJob());
    // Notification navigateur uniquement à la transition en cours -> terminé, pas au rechargement d'un job déjà fini.
    if (running) wasRunning.current = true;
    else if (wasRunning.current && (job?.status === 'done' || job?.status === 'error') && 'Notification' in window && Notification.permission === 'granted') {
      wasRunning.current = false;
      const ok = job.status === 'done';
      const n = new Notification(ok ? 'Votre vidéo est prête !' : 'La génération a échoué', { body: job.title, tag: `job-${job.id}` });
      n.onclick = () => (window.focus(), n.close());
    }
  }, [job?.status]);

  if (error)
    return (
      <section className="job">
        <h1>Introuvable</h1>
        <Err text={error} />
        <Button onClick={onReset}>Nouvelle génération</Button>
      </section>
    );
  if (!job) return null;
  if (job.result && (job.status === 'done' || job.status === 'error')) return <Recap job={job} onReset={onReset} />;

  if (job.status === 'error')
    return (
      <section className="job">
        <h1>La génération a échoué</h1>
        <Err text={job.error} />
        <div className="panel">
          <StepList steps={job.steps} />
        </div>
        <Journal log={job.log} open />
        <Button onClick={() => (location.hash = `#/edit/${job.id}`)}>Modifier et relancer</Button>
        <Button appearance="ghost" onClick={onReset}>Revenir au formulaire</Button>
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
        <StepList steps={job.steps} />
      </div>
      <Button appearance="ghost" onClick={onReset}>Retour au formulaire</Button>
    </section>
  );
}
