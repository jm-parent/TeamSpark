import { useEffect, useState, type ReactNode } from 'react';
import type { VideoChoice, VideoEngine } from './draft';

export type VideoEngines = Record<VideoEngine, boolean>;

const icon = (d: ReactNode) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

export const VIDEO_CHOICES: Record<VideoChoice, { name: string; hint: string; icon: ReactNode }> = {
  hyperframes: {
    name: 'Hyperframe',
    hint: 'Composition HTML',
    icon: icon(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 5v14M17 5v14M3 10h4M3 14h4M17 10h4M17 14h4" /></>),
  },
  brag: {
    name: 'Brag',
    hint: 'Scènes et narration',
    icon: icon(<><path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1Z" /><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" /></>),
  },
  raea: {
    name: 'Raea',
    hint: 'Composition TSX (CLI)',
    icon: icon(<><path d="M6 4l14 8-14 8Z" /></>),
  },
  all: {
    name: 'Les 3',
    hint: 'Compare les trois sur le même brief',
    icon: icon(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="8.5" y="14" width="7" height="7" rx="1.5" /></>),
  },
};

const FALLBACK: VideoEngines = { brag: true, hyperframes: true, raea: false };

// Moteurs réellement disponibles sur le serveur (raea n'est proposé que s'il est installé).
export function useVideoEngines() {
  const [engines, setEngines] = useState<VideoEngines>();
  useEffect(() => {
    fetch('/api/me')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((me) => setEngines({ ...FALLBACK, ...me.videoEngines }))
      .catch(() => setEngines(FALLBACK));
  }, []);
  return engines;
}

export function videoChoiceAvailable(choice: VideoChoice, engines: VideoEngines) {
  return choice === 'all' ? engines.raea : engines[choice];
}

export function VideoEnginePicker({ engines, value, onChange }: { engines?: VideoEngines; value: VideoChoice; onChange: (v: VideoChoice) => void }) {
  if (!engines) return <p className="note">Chargement des moteurs vidéo…</p>;
  return (
    <fieldset className="model-picker">
      <legend>Moteur vidéo</legend>
      <div className="choices wrap" role="radiogroup" aria-label="Moteur vidéo" data-sparky="video-engine">
        {(Object.keys(VIDEO_CHOICES) as VideoChoice[]).map((c) => {
          const available = videoChoiceAvailable(c, engines);
          const { name, hint, icon: glyph } = VIDEO_CHOICES[c];
          return (
            <label key={c} className="choice" data-engine={c}>
              <input type="radio" name="videoEngine" value={c} checked={value === c} disabled={!available} onChange={() => onChange(c)} />
              <span className="choice-icon">{glyph}</span>
              {name}
              <small>{available ? hint : 'Nécessite raea (non installé)'}</small>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
