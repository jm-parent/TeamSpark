import { useState } from 'react';
import { improvePrompt } from '../api';
import { DEFAULT_MODEL, MODELS, type ModelId } from '../models';

const PROMPT_MAX_CHARS = 1500;

interface Props {
  prompt: string;
  model: ModelId;
  styleSlug: string | null;
  onPrompt: (value: string) => void;
  onModel: (value: ModelId) => void;
  onBack: () => void;
  onValider: () => void;
}

export function ConsigneStep({ prompt, model, styleSlug, onPrompt, onModel, onBack, onValider }: Props) {
  const [ameliorationEnCours, setAmeliorationEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function ameliorer() {
    setAmeliorationEnCours(true);
    setErreur(null);
    try {
      onPrompt(await improvePrompt(prompt, styleSlug, model));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Amélioration impossible.');
    } finally {
      setAmeliorationEnCours(false);
    }
  }

  return (
    <section className="step">
      <h2>3. Consigne (facultatif)</h2>
      <p className="hint">Décrivez la scène à animer, ou laissez vide pour passer cette étape.</p>
      <div className="prompt-field">
        <label htmlFor="consigne">Votre consigne</label>
        <textarea
          id="consigne"
          rows={4}
          maxLength={PROMPT_MAX_CHARS}
          placeholder="Ex. : le personnage sourit et lève la main, la pluie tombe doucement"
          value={prompt}
          onChange={(e) => onPrompt(e.target.value)}
        />
        <div className="prompt-actions">
          <button
            type="button"
            onClick={ameliorer}
            disabled={!prompt.trim() || ameliorationEnCours}
            aria-describedby="consigne-aide"
          >
            {ameliorationEnCours ? 'Amélioration…' : 'Améliorer la description'}
          </button>
          <span className="muted">
            {prompt.length}/{PROMPT_MAX_CHARS}
          </span>
        </div>
        <span id="consigne-aide" className="muted">
          L’IA reformule votre scène en mise en scène précise, sans changer votre idée.
        </span>
        {erreur && (
          <p className="alert" role="alert">
            {erreur}
          </p>
        )}
      </div>
      <fieldset className="model-field">
        <legend>Modèle de génération</legend>
        <div className="model-grid">
          {MODELS.map((m) => (
            <button
              key={m.id}
              type="button"
              className="model-card"
              aria-pressed={model === m.id}
              onClick={() => onModel(m.id)}
            >
              <strong>{m.name}</strong>
              {m.id === DEFAULT_MODEL && <span className="muted">Par défaut</span>}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="actions">
        <button type="button" onClick={onBack}>
          Retour
        </button>
        <button type="button" className="primary" onClick={onValider}>
          Valider
        </button>
      </div>
    </section>
  );
}

