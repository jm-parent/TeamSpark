import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { MagicWand01Icon } from '@hugeicons/core-free-icons';
import { improvePrompt } from './api';
import { DEFAULT_MODEL, MODELS, type ModelId } from './models';
import DecryptedText from './bits/DecryptedText';
import { PaneHead } from './PaneHead';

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
  // Incrémenté à chaque amélioration réussie : remonte l'annonce pour rejouer son effet.
  const [ameliorations, setAmeliorations] = useState(0);

  async function ameliorer() {
    setAmeliorationEnCours(true);
    setErreur(null);
    try {
      onPrompt(await improvePrompt(prompt, styleSlug, model));
      setAmeliorations((n) => n + 1);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Amélioration impossible.');
    } finally {
      setAmeliorationEnCours(false);
    }
  }

  const index = MODELS.findIndex((m) => m.id === model);

  return (
    <section className="pane">
      <PaneHead title="Décrivez la scène">Ce qui doit bouger, et comment. Facultatif : laissez vide pour une animation libre.</PaneHead>
      <div className="field">
        <label htmlFor="consigne">Votre consigne</label>
        <div className="prompt-box">
          <textarea
            id="consigne"
            rows={5}
            maxLength={PROMPT_MAX_CHARS}
            placeholder="Ex. : le personnage sourit et lève la main, la pluie tombe doucement"
            value={prompt}
            aria-describedby="consigne-aide"
            onChange={(e) => onPrompt(e.target.value)}
          />
          <div className="prompt-bar">
            <button type="button" className="btn btn-sm" onClick={ameliorer} disabled={!prompt.trim() || ameliorationEnCours}>
              <HugeiconsIcon icon={MagicWand01Icon} />
              {ameliorationEnCours ? 'Amélioration…' : 'Améliorer la description'}
            </button>
            {ameliorations > 0 && !ameliorationEnCours && (
              <span className="improved" role="status">
                <DecryptedText key={ameliorations} text="Description réécrite par l’IA" animateOn="view" sequential speed={30} />
              </span>
            )}
            <span className="count">
              {prompt.length}/{PROMPT_MAX_CHARS}
            </span>
          </div>
        </div>
        <span id="consigne-aide" className="prompt-help">
          « Améliorer » reformule votre scène en mise en scène précise, sans changer votre idée.
        </span>
        {erreur && (
          <p className="alert" role="alert">
            {erreur}
          </p>
        )}
      </div>

      <fieldset className="models field">
        <legend>Modèle de génération</legend>
        <div
          className="segmented"
          role="radiogroup"
          aria-label="Modèle de génération"
          onKeyDown={(e) => {
            const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
            if (!delta) return;
            e.preventDefault();
            const next = MODELS[(index + delta + MODELS.length) % MODELS.length];
            onModel(next.id);
            (e.currentTarget.querySelector(`[data-model="${next.id}"]`) as HTMLButtonElement | null)?.focus();
          }}
        >
          <span
            className="segmented-glider"
            aria-hidden="true"
            style={{ width: `calc((100% - 8px) / ${MODELS.length})`, transform: `translateX(${index * 100}%)` }}
          />
          {MODELS.map((m) => (
            <button key={m.id} type="button" role="radio" data-model={m.id} tabIndex={model === m.id ? 0 : -1} aria-checked={model === m.id} onClick={() => onModel(m.id)}>
              {m.name}
              <small>{m.id === DEFAULT_MODEL ? 'Équilibré · par défaut' : m.id.includes('haiku') ? 'Le plus rapide' : 'Le plus soigné'}</small>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="actions">
        <button type="button" className="btn btn-ghost spacer" onClick={onBack}>
          Retour
        </button>
        <button type="button" className="btn btn-primary" onClick={onValider}>
          Valider la consigne
        </button>
      </div>
    </section>
  );
}
