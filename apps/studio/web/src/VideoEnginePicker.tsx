import { useEffect, useState } from 'react';
import type { VideoEngine } from './draft';

export type VideoEngines = Record<VideoEngine, boolean>;

export const VIDEO_ENGINE_LABELS: Record<VideoEngine, { name: string; hint: string }> = {
  brag: { name: 'Brag', hint: 'Skill brag : vidéo complète avec ses scènes et sa narration.' },
  hyperframes: { name: 'HyperFrames', hint: 'Composition HTML rendue avec le skill hyperframes.' },
  raea: { name: 'raea', hint: 'Composition TSX rendue par la CLI raea.' },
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

export function VideoEnginePicker({ engines, value, onChange }: { engines?: VideoEngines; value: VideoEngine; onChange: (v: VideoEngine) => void }) {
  if (!engines) return <p className="note">Chargement des moteurs vidéo…</p>;
  return (
    <fieldset className="model-picker">
      <legend>Moteur vidéo</legend>
      <div className="choices" role="radiogroup" aria-label="Moteur vidéo">
        {(Object.keys(VIDEO_ENGINE_LABELS) as VideoEngine[]).map((e) => (
          <label key={e} className="choice">
            <input type="radio" name="videoEngine" value={e} checked={value === e} disabled={!engines[e]} onChange={() => onChange(e)} />
            {VIDEO_ENGINE_LABELS[e].name}
            {!engines[e] && <span className="note"> (non installé)</span>}
          </label>
        ))}
      </div>
      <p className="note">{VIDEO_ENGINE_LABELS[value].hint}</p>
    </fieldset>
  );
}
