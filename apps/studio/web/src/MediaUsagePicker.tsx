import type { ReactNode } from 'react';
import { imageUsageLevel, imageUsageLevels } from './examples';

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const ICONS: Record<string, ReactNode> = {
  bolt: svg(<path d="M13 2 4 14h7l-1 8 9-12h-7z" />),
  bulb: svg(<><path d="M9 18h6M10 21h4" /><path d="M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z" /></>),
  coins: svg(<><ellipse cx="12" cy="6" rx="7" ry="3" /><path d="M5 6v4c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 10v4c0 1.7 3.1 3 7 3s7-1.3 7-3v-4M5 14v4c0 1.7 3.1 3 7 3s7-1.3 7-3v-4" /></>),
  film: svg(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>),
  expand: svg(<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />),
};

export function MediaUsagePicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const current = imageUsageLevel(value).value;
  return (
    <div className="field-group usage-picker">
      <div className="usage-head">
        <span className="field-title">Présence des médias dans les scènes</span>
        <span className="usage-tag">Répartition du flux visuel</span>
      </div>
      <div className="choices wrap usage-cards" role="radiogroup" aria-label="Présence des médias dans les scènes" data-sparky="imageUsage">
        {imageUsageLevels.map((level, i) => (
          <label key={level.value} className="choice usage-card">
            <input type="radio" name="imageUsage" value={level.value} checked={current === level.value} onChange={() => onChange(level.value)} />
            <span className="usage-top">
              <span className="usage-icon">{ICONS[level.icon]}</span>
              {'recommended' in level ? <span className="usage-reco">Recommandé</span> : <span className="usage-badge">{level.badge}</span>}
            </span>
            <b className="usage-title">{level.label}</b>
            <span className={'recommended' in level ? 'usage-sub hot' : 'usage-sub'}>{level.subtitle}</span>
            <span className="usage-desc">{level.hint}</span>
            <span className="usage-bars" aria-hidden="true">
              {[0, 1, 2, 3].map((n) => <i key={n} className={n < i ? 'on' : ''} />)}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
