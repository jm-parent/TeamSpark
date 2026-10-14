import { durationPresets, RECOMMENDED_DURATION, sceneRange } from './examples';

export function DurationPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [low, high] = sceneRange(value);
  return (
    <div className="field-group usage-picker duration-picker">
      <div className="usage-head">
        <div className="duration-title">
          <span className="field-title">Durée de la vidéo</span>
          <span className="duration-pill">{value} s{value === RECOMMENDED_DURATION ? ' (Recommandé)' : ''}</span>
        </div>
        <span className="usage-badge duration-scenes">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" />
          </svg>
          Env. {low} à {high} scènes générées
        </span>
      </div>
      <p className="duration-sub">Calibrez le tempo exact et le volume narratif de votre capsule.</p>
      <span className="field-title duration-kicker">Formats & presets recommandés</span>
      <div className="choices wrap usage-cards" role="radiogroup" aria-label="Durée de la vidéo" data-sparky="duration">
        {durationPresets.map((p) => (
          <label key={p.value} className="choice usage-card duration-card">
            <input type="radio" name="duration" value={p.value} checked={value === p.value} onChange={() => onChange(p.value)} />
            <span className="duration-top">
              <b className="usage-title">{p.label}</b>
              <span className="usage-badge">{p.value}s</span>
            </span>
            <span className="usage-desc">{p.hint}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
