import { useState } from 'react';

const THEMES = [
  { id: 'ambre', label: 'Ambre' },
  { id: 'magellan', label: 'Magellan' },
  { id: 'magellan-sombre', label: 'Magellan sombre' },
  { id: 'ocean', label: 'Océan' },
  { id: 'foret', label: 'Forêt' },
];
const KEY = 'studio-theme';

const read = () => {
  const saved = localStorage.getItem(KEY);
  return THEMES.some((t) => t.id === saved) ? saved! : THEMES[0].id;
};

// Appliqué dès l'import pour éviter un flash au chargement.
document.documentElement.dataset.theme = read();

export default function ThemeSwitcher() {
  const [theme, setTheme] = useState(read);

  const change = (id: string) => {
    document.documentElement.dataset.theme = id;
    localStorage.setItem(KEY, id);
    setTheme(id);
  };

  return (
    <label className="theme">
      <span>Thème</span>
      <select value={theme} onChange={(e) => change(e.target.value)}>
        {THEMES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </label>
  );
}
