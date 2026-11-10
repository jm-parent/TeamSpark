import { HugeiconsIcon } from '@hugeicons/react';
import { Tick02Icon, UnavailableIcon } from '@hugeicons/core-free-icons';
import type { ReactNode } from 'react';
import type { StyleCatalogue } from './api';
import SpotlightCard from './bits/SpotlightCard';
import { PaneHead } from './PaneHead';

// Valeur de la sélection quand l'utilisateur ne veut aucun style (distincte de null : rien choisi).
export const SANS_STYLE = '';
export const SANS_STYLE_NAME = 'Sans style';

interface Props {
  catalogue: StyleCatalogue | null;
  selected: string | null;
  onSelect: (slug: string) => void;
  onBack: () => void;
  onValider: () => void;
}

function StyleCard({ glyph, name, resume, selected, onSelect }: { glyph: ReactNode; name: string; resume: string; selected: boolean; onSelect: () => void }) {
  return (
    <SpotlightCard
      className="style-card p-0! rounded-2xl!"
      data-selected={selected || undefined}
      spotlightColor="rgba(255, 181, 71, 0.22)"
      spotlightSize={220}
      borderGlow={0.8}
    >
      <button type="button" className="style-btn" aria-pressed={selected} onClick={onSelect}>
        <span className="style-glyph" aria-hidden="true">
          {glyph}
        </span>
        <strong>{name}</strong>
        <span className="resume">{resume}</span>
      </button>
      {selected && (
        <span className="style-check" aria-hidden="true">
          <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.4} />
        </span>
      )}
    </SpotlightCard>
  );
}

export function StyleStep({ catalogue, selected, onSelect, onBack, onValider }: Props) {
  return (
    <section className="pane">
      <PaneHead title="Choisissez un style">La direction artistique appliquée à l’animation. Facultatif : « Sans style » garde le rendu d’origine.</PaneHead>
      <div className="style-grid">
        <StyleCard
          glyph={<HugeiconsIcon icon={UnavailableIcon} size={22} />}
          name={SANS_STYLE_NAME}
          resume="L’image garde son rendu d’origine, seule la scène s’anime."
          selected={selected === SANS_STYLE}
          onSelect={() => onSelect(SANS_STYLE)}
        />
      </div>
      {!catalogue && (
        <div className="category" role="status" aria-label="Chargement des styles">
          <div className="style-grid">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="skeleton" aria-hidden="true" />
            ))}
          </div>
        </div>
      )}
      {catalogue?.categories.map((category, ci) => (
        <div key={category} className="category" role="group" aria-labelledby={`cat-${ci}`}>
          <h3 id={`cat-${ci}`}>{category}</h3>
          <div className="style-grid">
            {catalogue.styles
              .filter((style) => style.category === category)
              .map((style) => (
                <StyleCard
                  key={style.slug}
                  glyph={style.icone}
                  name={style.name}
                  resume={style.resume}
                  selected={selected === style.slug}
                  onSelect={() => onSelect(style.slug)}
                />
              ))}
          </div>
        </div>
      ))}
      <div className="actions">
        <button type="button" className="btn btn-ghost spacer" onClick={onBack}>
          Retour
        </button>
        <button type="button" className="btn btn-primary" disabled={selected === null} onClick={onValider}>
          Valider le style
        </button>
      </div>
    </section>
  );
}
