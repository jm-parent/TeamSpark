import type { Job } from './api';

interface Props {
  job: Job;
  onRetry: () => void;
}

const ICON: Record<string, string> = { done: '✓', active: '…', pending: '○' };

export function ProgressStep({ job, onRetry }: Props) {
  const failed = job.status === 'error';
  return (
    <section className="step">
      <h2>3. Génération en cours</h2>
      <p className="hint">Style : {job.style.name}. Comptez plusieurs minutes, ne fermez pas la page.</p>
      <ol className="steps" aria-live="polite">
        {job.steps.map((step) => (
          <li key={step.label} className={`step-item ${step.state}`}>
            <span className="step-icon" aria-hidden="true">{ICON[step.state]}</span>
            {step.label}
          </li>
        ))}
      </ol>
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
