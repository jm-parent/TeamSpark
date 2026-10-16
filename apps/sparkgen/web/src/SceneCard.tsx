import { useState } from 'react';
import type { Scene, Visual } from './api.ts';
import { LIMITS } from './editor.ts';

// Instruction de régénération : même plafond que le serveur (2000 caractères).
const INSTRUCTION_MAX = 2000;

type Props = {
  scene: Scene;
  index: number;
  count: number;
  readOnly: boolean;
  regenerating: boolean;
  errors: string[];
  onChange: (patch: Partial<Scene>) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
  onRegenerate: (instruction: string) => void;
};

const VISUAL_LABELS: Record<Visual['type'], string> = {
  image: 'Image',
  texte: 'Texte',
  aucun: 'Aucun',
};

export function SceneCard({
  scene,
  index,
  count,
  readOnly,
  regenerating,
  errors,
  onChange,
  onMove,
  onRemove,
  onRegenerate,
}: Props) {
  const [instruction, setInstruction] = useState('');
  const n = index + 1;

  const setVisual = (patch: Partial<Visual>) => onChange({ visuel: { ...scene.visuel, ...patch } });

  const changeType = (type: Visual['type']) => {
    onChange({ visuel: type === 'image' ? { type, source: scene.visuel.source ?? '' } : { type } });
  };

  return (
    <article className="card">
      <header className="card-header">
        <h3>Scène {n}</h3>
        <div className="card-buttons">
          <button type="button" className="secondary" onClick={() => onMove(index - 1)} disabled={readOnly || index === 0} aria-label={`Monter la scène ${n}`}>
            Monter
          </button>
          <button type="button" className="secondary" onClick={() => onMove(index + 1)} disabled={readOnly || index === count - 1} aria-label={`Descendre la scène ${n}`}>
            Descendre
          </button>
          <button type="button" className="danger" onClick={onRemove} disabled={readOnly} aria-label={`Supprimer la scène ${n}`}>
            Supprimer
          </button>
        </div>
      </header>

      <div className="grid">
        <label>
          Titre
          <input type="text" value={scene.titre} disabled={readOnly} onChange={(e) => onChange({ titre: e.target.value })} />
        </label>
        <label>
          Durée (s, {LIMITS.sceneMin}–{LIMITS.sceneMax})
          <input
            type="number"
            min={LIMITS.sceneMin}
            max={LIMITS.sceneMax}
            step={1}
            value={Number.isFinite(scene.duree) ? scene.duree : ''}
            disabled={readOnly}
            onChange={(e) => onChange({ duree: Number(e.target.value) })}
          />
        </label>
        <label className="wide">
          Message
          <textarea rows={2} value={scene.message} disabled={readOnly} onChange={(e) => onChange({ message: e.target.value })} />
        </label>
        <label className="wide">
          Texte à l'écran
          <input type="text" value={scene.texte_ecran} disabled={readOnly} onChange={(e) => onChange({ texte_ecran: e.target.value })} />
        </label>
        <label>
          Visuel
          <select value={scene.visuel.type} disabled={readOnly} onChange={(e) => changeType(e.target.value as Visual['type'])}>
            {(Object.keys(VISUAL_LABELS) as Visual['type'][]).map((type) => (
              <option key={type} value={type}>
                {VISUAL_LABELS[type]}
              </option>
            ))}
          </select>
        </label>
        {scene.visuel.type === 'image' && (
          <label>
            Source de l'image
            <input type="text" value={scene.visuel.source ?? ''} disabled={readOnly} onChange={(e) => setVisual({ source: e.target.value })} />
          </label>
        )}
      </div>

      {errors.length > 0 && (
        <ul className="scene-errors" role="alert">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}

      <div className="regenerate">
        <label className="wide">
          Régénérer cette scène : instruction
          <textarea
            rows={2}
            maxLength={INSTRUCTION_MAX}
            value={instruction}
            disabled={readOnly}
            onChange={(e) => setInstruction(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="secondary"
          disabled={readOnly || instruction.trim() === ''}
          onClick={() => onRegenerate(instruction.trim())}
        >
          {regenerating ? 'Régénération…' : 'Régénérer'}
        </button>
      </div>
    </article>
  );
}
