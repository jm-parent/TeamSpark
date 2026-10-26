import { type ReactNode, useEffect, useState } from 'react';

const STEPS = ['Plan du storyboard', 'Maquettes des scènes', 'Vidéo'];

// Seul le plan est en cours tant qu'aucun storyboard n'existe : la première étape est active.
export function StoryboardWaiting({ logText, error, action }: { logText?: string; error?: string; action: ReactNode }) {
  const [startedAt] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);

  return (
    <div className="storyboard-waiting" role="status" aria-live="polite">
      <div className="storyboard-waiting-head">
        <h2>Rédaction du storyboard</h2>
        <span className="muted small">{seconds} s</span>
      </div>

      <ol className="storyboard-steps">
        {STEPS.map((label, i) => (
          <li key={label} className={i === 0 ? 'current' : 'todo'} aria-current={i === 0 ? 'step' : undefined}>
            <span className="storyboard-step-dot" aria-hidden="true" />
            {label}
          </li>
        ))}
      </ol>

      {logText && <p className="muted small">{logText}</p>}

      <div className="storyboard-skeletons" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="storyboard-skeleton">
            <span className="storyboard-skeleton-bar wide" />
            <span className="storyboard-skeleton-bar" />
            <span className="storyboard-skeleton-bar short" />
          </div>
        ))}
      </div>

      {error && <p className="alert" role="alert">{error}</p>}
      <div className="storyboard-waiting-action">{action}</div>
    </div>
  );
}
