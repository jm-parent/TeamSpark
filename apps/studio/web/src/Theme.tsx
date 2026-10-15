import { useState } from 'react';
import { unlock } from './achievementsStore';

const THEMES = [
  { id: 'ambre', label: 'Ambre', color: '#f59e0b' },
  { id: 'magellan', label: 'Magellan', color: '#000082' },
  { id: 'magellan-sombre', label: 'Magellan sombre', color: '#6f8cff' },
  { id: 'ocean', label: 'Océan', color: '#22d3ee' },
  { id: 'foret', label: 'Forêt', color: '#166534' },
];
const KEY = 'studio-theme';

const read = () => {
  const saved = localStorage.getItem(KEY);
  return THEMES.some((t) => t.id === saved) ? saved! : THEMES[0].id;
};

// Appliqué dès l'import pour éviter un flash au chargement.
document.documentElement.dataset.theme = read();

export default function ThemePicker() {
  const [theme, setTheme] = useState(read);

  const change = (id: string) => {
    document.documentElement.dataset.theme = id;
    localStorage.setItem(KEY, id);
    setTheme(id);
    unlock('theme');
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
