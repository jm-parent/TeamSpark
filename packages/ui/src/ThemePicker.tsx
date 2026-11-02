import { useState } from 'react';

export const THEMES = [
  { id: 'ambre', label: 'Ambre', color: '#f59e0b' },
  { id: 'magellan', label: 'Magellan', color: '#000082' },
  { id: 'magellan-sombre', label: 'Magellan sombre', color: '#6f8cff' },
  { id: 'ocean', label: 'Océan', color: '#22d3ee' },
  { id: 'foret', label: 'Forêt', color: '#166534' },
];

const DEFAULT_THEME = 'magellan-sombre';

// Même origine pour tout Sparks : une seule clé, le thème choisi suit l'utilisateur d'une app à l'autre.
const KEY = 'sparks-theme';

const read = () => {
  const saved = localStorage.getItem(KEY);
  return THEMES.some((t) => t.id === saved) ? saved! : DEFAULT_THEME;
};

// Appliqué dès l'import pour éviter un flash au chargement.
// Le thème « Magellan sombre » lit les tokens sombres du design system, qui s'activent par data-mgl-color-scheme.
const applyTheme = (id: string) => {
  const el = document.documentElement;
  el.dataset.theme = id;
  if (id === 'magellan-sombre') el.dataset.mglColorScheme = 'dark';
  else delete el.dataset.mglColorScheme;
};

applyTheme(read());

export default function ThemePicker({ onChange }: { onChange?: (id: string) => void }) {
  const [theme, setTheme] = useState(read);

  const change = (id: string) => {
    applyTheme(id);
    localStorage.setItem(KEY, id);
    setTheme(id);
    onChange?.(id);
  };

  return (
    <div className="theme-swatches" role="radiogroup" aria-label="Thème d’affichage">
      {THEMES.map((t) => (
        <label key={t.id} title={t.label}>
          <input type="radio" name="theme" value={t.id} checked={theme === t.id} onChange={() => change(t.id)} />
          <span style={{ background: t.color }} />
          <small>{t.label}</small>
        </label>
      ))}
    </div>
  );
}
