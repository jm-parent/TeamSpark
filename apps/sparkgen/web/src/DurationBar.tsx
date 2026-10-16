import { LIMITS } from './editor.ts';

type Props = {
  total: number;
  max: number;
};

export function DurationBar({ total, max }: Props) {
  const over = total > max;
  const percent = Math.min(100, (total / max) * 100);
  return (
    <div className={over ? 'duration over' : 'duration'}>
      <div className="duration-label">
        Durée totale : <strong>{total} s</strong> / {max} s
      </div>
      <div className="duration-track" aria-hidden="true">
        <div className="duration-fill" style={{ width: `${percent}%` }} />
      </div>
      {over && (
        <p className="alert" role="alert">
          La durée dépasse {max} s : réduisez les scènes avant de valider.
        </p>
      )}
      <p className="muted small">
        Chaque scène dure entre {LIMITS.sceneMin} et {LIMITS.sceneMax} s.
      </p>
    </div>
  );
}
