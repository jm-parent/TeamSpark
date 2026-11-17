import { useEffect, useRef, useState } from 'react';
import type { Job, Step } from '../api';

interface Props {
  job: Job;
  onRetry: () => void;
}

type View = 'done' | 'active' | 'pending' | 'error';

const STATE_LABEL: Record<View, string> = { done: 'Terminé', active: 'En cours', error: 'Échec', pending: 'En attente' };

// Une étape active devient en erreur quand le job échoue.
const viewOf = (s: Step, failed: boolean): View => (failed && s.state === 'active' ? 'error' : s.state);

// Suit le bas du journal tant que l'étape tourne et que l'utilisateur n'a pas remonté la page.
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

function StepList({ steps, failed }: { steps: Step[]; failed: boolean }) {
  const [now, setNow] = useState(Date.now());
  const running = !failed && steps.some((s) => s.state === 'active');
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  return (
    <ol className="stages">
      {steps.map((s, i) => {
        const view = viewOf(s, failed);
        return (
          <li key={s.label} className={view === 'active' ? 'running' : view}>
            <details open={view === 'error'}>
              <summary>
                <span className="mark">{view === 'done' ? '✓' : view === 'error' ? '!' : view === 'pending' ? i + 1 : ''}</span>
                <span>{s.label}</span>
                <span className="state">{[STATE_LABEL[view], duration(s, now)].filter(Boolean).join(' · ')}</span>
                <span className="count">{s.log.length ? `${s.log.length} lignes` : ''}</span>
              </summary>
              <StepLog lines={s.log} follow={view === 'active'} />
            </details>
          </li>
        );
      })}
    </ol>
  );
}

export function ProgressStep({ job, onRetry }: Props) {
  const failed = job.status === 'error';
  const total = job.steps.length;
  const done = job.steps.filter((s) => s.state === 'done').length;
  const current = job.steps.findIndex((s) => s.state === 'active');
  const percent = total ? Math.round((done / total) * 100) : 0;
  const etat = failed
    ? current >= 0 ? `Échec à l’étape ${current + 1} sur ${total}` : 'Échec'
    : current >= 0 ? `Étape ${current + 1} sur ${total} en cours` : `${done} étapes sur ${total} terminées`;

  return (
    <section className="step">
      <h2>4. Génération en cours</h2>
      <p className="hint">{job.kind === 'video' ? 'Vidéo en cours de maxxage : comptez jusqu’à une heure.' : `${job.style ? `Style : ${job.style.name}.` : 'Sans style.'} Comptez plusieurs minutes.`} Vous pouvez quitter la page : la génération continue et se retrouve dans l’Historique (menu du compte).</p>
      <div className="meter-head" aria-live="polite">
        <div>
          <b>Avancement global</b>
          <small>{etat}</small>
        </div>
        <strong>{percent}%</strong>
      </div>
      <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <i style={{ width: `${percent}%` }} />
      </div>
      <StepList steps={job.steps} failed={failed} />
      {failed && (
        <div className="alert" role="alert">
          <p>La génération a échoué. {job.error ?? ''}</p>
          <button type="button" onClick={onRetry}>
            Recommencer
          </button>
        </div>
      )}
    </section>
  );
}

