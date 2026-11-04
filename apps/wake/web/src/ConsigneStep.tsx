import { DEFAULT_MODEL, MODELS, type ModelId } from './models';

const PROMPT_MAX_CHARS = 500;

interface Props {
  styleName: string;
  prompt: string;
  busy: boolean;
  model: ModelId;
  onPrompt: (value: string) => void;
  onModel: (value: ModelId) => void;
  onBack: () => void;
  onGenerate: () => void;
}

export function ConsigneStep({
  styleName,
  prompt,
  busy,
  model,
  onPrompt,
  onModel,
  onBack,
  onGenerate,
}: Props) {
  return (
    <section className="step">
      <h2>3. Consigne (facultatif)</h2>
      <p className="hint">Style : {styleName}. Décrivez la scène à animer, ou passez cette étape.</p>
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
        <span className="muted">
          {prompt.length}/{PROMPT_MAX_CHARS}
        </span>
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
        <button type="button" className="primary" disabled={busy} onClick={onGenerate}>
          {busy ? 'Lancement…' : 'Générer'}
        </button>
      </div>
    </section>
  );
}
