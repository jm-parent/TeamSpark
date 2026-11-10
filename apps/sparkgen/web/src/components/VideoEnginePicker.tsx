// Outil de génération vidéo choisi avant le lancement. « Les 3 » lance les trois moteurs sur le même job pour comparer.
export type GenEngine = 'hyperframes' | 'brag' | 'raea';
export type GenChoice = GenEngine | 'all';

const OPTIONS: { id: GenChoice; title: string; description: string; icon: string }[] = [
  { id: 'hyperframes', title: 'Hyperframe', description: 'Composition HTML rendue en MP4.', icon: 'fa-film' },
  { id: 'brag', title: 'Brag', description: 'Vidéo de lancement avec le skill Brag.', icon: 'fa-bullhorn' },
  { id: 'raea', title: 'Raea', description: 'Vidéo rendue avec la CLI raea.', icon: 'fa-cube' },
  { id: 'all', title: 'Les 3', description: 'Lance les trois outils pour comparer.', icon: 'fa-layer-group' },
];

export function VideoEnginePicker({ value, onChange }: { value: GenChoice; onChange: (engine: GenChoice) => void }) {
  return (
    <fieldset className="engine-picker">
      <legend className="engine-picker-legend">Outil de génération vidéo</legend>
      <div className="engine-cards">
        {OPTIONS.map((option) => (
          <label key={option.id} className={`engine-card${value === option.id ? ' is-selected' : ''}`}>
            <input
              type="radio"
              name="video-engine"
              value={option.id}
              checked={value === option.id}
              onChange={() => onChange(option.id)}
            />
            <i className={`fa-solid ${option.icon}`} aria-hidden="true" />
            <span className="engine-card-title">{option.title}</span>
            <small className="muted">{option.description}</small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
