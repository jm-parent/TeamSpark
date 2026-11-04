import type { StyleCatalogue } from './api';

interface Props {
  catalogue: StyleCatalogue | null;
  selected: string | null;
  busy: boolean;
  onSelect: (slug: string) => void;
  onBack: () => void;
  onGenerate: () => void;
}

export function StyleStep({ catalogue, selected, busy, onSelect, onBack, onGenerate }: Props) {
  return (
    <section className="step">
      <h2>2. Choisissez un style</h2>
      {!catalogue && <p className="hint">Chargement des styles…</p>}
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
