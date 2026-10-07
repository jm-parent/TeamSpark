export type StepDef = { id: string; label: string };

export default function Stepper({ steps, current, reached, onGo }: { steps: StepDef[]; current: number; reached: string[]; onGo: (i: number) => void }) {
  return (
    <nav aria-label="Étapes de la saisie">
      <ol className="stepper">
        {steps.map((s, i) => (
          <li key={s.id} aria-current={i === current ? 'step' : undefined} className={i === current ? 'current' : reached.includes(s.id) ? 'done' : ''}>
            {reached.includes(s.id) && i !== current ? (
              <button type="button" className="link" onClick={() => onGo(i)}>
                <b>{i + 1}</b> {s.label}
              </button>
            ) : (
              <span>
                <b>{i + 1}</b> {s.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
