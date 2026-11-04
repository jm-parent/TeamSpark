import type { StyleCatalogue } from './api';

const PROMPT_MAX_CHARS = 500;

interface Props {
  catalogue: StyleCatalogue | null;
  selected: string | null;
  prompt: string;
  busy: boolean;
  onSelect: (slug: string) => void;
  onPrompt: (value: string) => void;
  onBack: () => void;
  onGenerate: () => void;
}

export function StyleStep({ catalogue, selected, prompt, busy, onSelect, onPrompt, onBack, onGenerate }: Props) {
  return (
    <section className="step">
      <h2>2. Choisissez un style</h2>
      {!catalogue && (
        <div className="style-grid" role="status" aria-label="Chargement des styles">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="style-card style-card-skeleton" aria-hidden="true">
              <span className="skeleton-bar skeleton-thumb" />
              <span className="skeleton-bar skeleton-title" />
              <span className="skeleton-bar skeleton-short" />
            </div>
          ))}
        </div>
      )}
      {catalogue?.categories.map((category) => (
        <fieldset key={category} className="category">
          <legend>{category}</legend>
          <div className="style-grid">
            {catalogue.styles
              .filter((style) => style.category === category)
              .map((style) => (
                <button
                  key={style.slug}
                  type="button"
                  className="style-card"
                  aria-pressed={selected === style.slug}
                  onClick={() => onSelect(style.slug)}
                >
                  <img
                    src={`${import.meta.env.BASE_URL}styles/${style.slug}.webp`}
                    alt=""
                    loading="lazy"
                    className="style-thumb"
                  />
                  <strong>{style.name}</strong>
                  <span lang="zh">{style.zh}</span>
                </button>
              ))}
          </div>
        </fieldset>
      ))}
      <div className="prompt-field">
        <label htmlFor="consigne">Votre consigne (facultatif)</label>
        <textarea
          id="consigne"
          rows={3}
          maxLength={PROMPT_MAX_CHARS}
          placeholder="Ex. : le personnage sourit et lève la main, la pluie tombe doucement"
          value={prompt}
          onChange={(e) => onPrompt(e.target.value)}
        />
        <span className="muted">
          {prompt.length}/{PROMPT_MAX_CHARS}
        </span>
      </div>
      <div className="actions">
        <button type="button" onClick={onBack}>
          Retour
        </button>
        <button type="button" className="primary" disabled={!selected || busy} onClick={onGenerate}>
          {busy ? 'Lancement…' : 'Générer'}
        </button>
      </div>
    </section>
  );
}
