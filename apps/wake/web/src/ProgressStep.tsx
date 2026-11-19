import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Alert02Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { logsUrl, type Job, type Step } from './api';
import AnimatedList from './bits/AnimatedList';
import CountUp from './bits/CountUp';
import DecryptedText from './bits/DecryptedText';
import { PaneHead } from './PaneHead';

interface Props {
  job: Job;
  onRetry: () => void;
}

type View = 'done' | 'active' | 'pending' | 'error';

const STATE_LABEL: Record<View, string> = { done: 'Terminé', active: 'En cours', error: 'Échec', pending: 'En attente' };

const LIST_THEME = {
  '--al-ink': '#efe7da',
  '--al-muted': 'rgb(239 231 218 / 0.6)',
  '--al-tile': 'linear-gradient(180deg, #2f261f 0%, #231c17 100%)',
  '--al-well': 'rgb(239 231 218 / 0.05)',
} as CSSProperties;

// Une étape active devient en erreur quand le job échoue.
const viewOf = (s: Step, failed: boolean): View => (failed && s.state === 'active' ? 'error' : s.state);

const duration = (s: Step, now: number) => {
  if (!s.startedAt) return '';
  const sec = Math.max(0, Math.round(((s.endedAt ?? now) - s.startedAt) / 1000));
  return sec >= 60 ? `${Math.floor(sec / 60)} min ${String(sec % 60).padStart(2, '0')} s` : `${sec} s`;
};

// Suit le bas du journal tant que l'étape tourne et que l'utilisateur n'a pas remonté le journal.
function StepLog({ lines, follow }: { lines: string[]; follow: boolean }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && follow && el.scrollHeight - el.scrollTop - el.clientHeight < 60) el.scrollTop = el.scrollHeight;
  }, [lines.length, follow]);
  return (
    <pre ref={ref} className="log" tabIndex={0}>
      {lines.length ? lines.join('\n') : 'Aucune trace pour cette étape.'}
    </pre>
  );
}

function useNow(running: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);
  return now;
}

export function ProgressStep({ job, onRetry }: Props) {
  const failed = job.status === 'error';
  const total = job.steps.length;
  const done = job.steps.filter((s) => s.state === 'done').length;
  const current = job.steps.findIndex((s) => s.state === 'active');
  const percent = total ? Math.round((done / total) * 100) : 0;
  const running = !failed && current >= 0;
  const now = useNow(running);
  // L'utilisateur peut épingler une étape pour lire son journal ; sinon on suit l'étape en cours.
  const [pinned, setPinned] = useState<number | null>(null);
  const followed = current >= 0 ? current : Math.max(0, done - 1);
  const shown = pinned ?? followed;
  const step = job.steps[shown];

  const etat = failed
    ? current >= 0 ? `Échec à l’étape ${current + 1} sur ${total}` : 'Échec'
    : current >= 0 ? `Étape ${current + 1} sur ${total}` : `${done} étapes sur ${total} terminées`;
  // L'amorce compte les étapes restantes, comme le décompte d'un film.
  const restantes = Math.max(total - done, failed ? 1 : 0);

  return (
    <section className="pane">
      <PaneHead title="Le projecteur tourne">
        {job.kind === 'video'
          ? 'Vidéo en cours de maxxage : comptez jusqu’à une heure.'
          : `${job.style ? `Style : ${job.style.name}.` : 'Sans style.'} Comptez plusieurs minutes.`} Vous pouvez quitter la page : la
        génération continue et se retrouve dans l’Historique.
      </PaneHead>

      <div className="projection">
        <div className="leader" data-running={running || undefined} data-failed={failed || undefined} aria-hidden="true">
          <span className="leader-cross" />
          <span className="leader-rings" />
          <span key={restantes} className="leader-num">
            {failed ? '!' : restantes}
          </span>
        </div>
        <div className="readout" aria-live="polite">
          <span className="readout-pct">
            <CountUp key={percent} from={Math.max(0, percent - 20)} to={percent} duration={0.9} trigger="load" />%
          </span>
          <span className="readout-state">{etat}</span>
          <span className="readout-now">
            {current >= 0 && <DecryptedText key={job.steps[current].label} text={job.steps[current].label} animateOn="view" sequential speed={25} />}
          </span>
          <div className="meter" role="progressbar" aria-label="Avancement global" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
            <i style={{ width: `${percent}%` }} />
          </div>
        </div>
      </div>

      {failed && (
        <div className="alert" role="alert">
          <HugeiconsIcon icon={Alert02Icon} size={20} />
          <span>La génération a échoué. {job.error ?? ''}</span>
          <button type="button" className="btn btn-sm" onClick={onRetry}>
            Recommencer
          </button>
        </div>
      )}

      <div className="log-export">
        <span>Journal :</span>
        <a className="btn btn-sm" href={logsUrl(job.id, 'md')} download>
          Arborescence (.md)
        </a>
        <a className="btn btn-sm" href={logsUrl(job.id, 'json')} download>
          Export complet (.json)
        </a>
      </div>

      <div className="reel">
        <AnimatedList
          key={pinned === null ? `suivi-${followed}` : 'epingle'}
          items={job.steps.map((s) => ({ id: s.label, title: s.label }))}
          initialSelectedIndex={shown}
          onItemSelect={(_, i) => setPinned(i === followed ? null : i)}
          renderItem={(_, i) => {
            const s = job.steps[i];
            const view = viewOf(s, failed);
            return (
              <span className="reel-item">
                <span className="reel-mark" data-view={view}>
                  {view === 'done' ? <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.6} /> : view === 'error' ? '!' : i + 1}
                </span>
                <span className="reel-text">
                  <strong>{s.label}</strong>
                  <span>{[STATE_LABEL[view], duration(s, now), s.log.length ? `${s.log.length} lignes` : ''].filter(Boolean).join(' · ')}</span>
                </span>
              </span>
            );
          }}
          animation="slide"
          animateOnce
          stagger={0.05}
          showGradients={false}
          frame={false}
          enableArrowNavigation
          accentColor="#ffb547"
          width="100%"
          maxHeight={420}
          gap={4}
          radius={12}
          style={LIST_THEME}
        />
        <div className="log-panel">
          <h3>Journal · {step?.label ?? '—'}</h3>
          {step && <StepLog lines={step.log} follow={viewOf(step, failed) === 'active'} />}
        </div>
      </div>
    </section>
  );
}
