// Outil de génération vidéo choisi avant le lancement. Raea et « Les 3 » sont affichés, mais pas encore disponibles sur Gen.
export type GenEngine = 'hyperframes' | 'brag';

const OPTIONS: { id: GenEngine | 'raea' | 'all'; title: string; description: string; icon: string; available: boolean }[] = [
  { id: 'hyperframes', title: 'Hyperframe', description: 'Composition HTML rendue en MP4.', icon: 'fa-film', available: true },
  { id: 'brag', title: 'Brag', description: 'Vidéo de lancement avec le skill Brag.', icon: 'fa-bullhorn', available: true },
  { id: 'raea', title: 'Raea', description: 'Non disponible sur Gen pour l’instant.', icon: 'fa-cube', available: false },
  { id: 'all', title: 'Les 3', description: 'Non disponible sur Gen pour l’instant.', icon: 'fa-layer-group', available: false },
];

export function VideoEnginePicker({ value, onChange }: { value: GenEngine; onChange: (engine: GenEngine) => void }) {
  return (
    <fieldset className="engine-picker">
      <legend className="engine-picker-legend">Outil de génération vidéo</legend>
      <div className="engine-cards">
        {OPTIONS.map((option) => (
          <label key={option.id} className={`engine-card${value === option.id ? ' is-selected' : ''}${option.available ? '' : ' is-disabled'}`}>
            <input
              type="radio"
              name="video-engine"
              value={option.id}
              checked={value === option.id}
              disabled={!option.available}
              onChange={() => onChange(option.id as GenEngine)}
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
