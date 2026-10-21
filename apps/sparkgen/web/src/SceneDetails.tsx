import { useState } from 'react';
import { errorMessage, refineScene, regenerateScene, updateScene, type Scene, type Theme } from './api.ts';

// Miroir de STORYBOARD_LIMITS et de validateScene (server/storyboard.mjs) : le serveur reste la référence.
const DUREE_MIN = 5;
const DUREE_MAX = 20;
const PALETTE_MAX = 2;
const DESCRIPTION_MAX = 1000;
const HEX = /^#[0-9a-f]{6}$/i;
const FALLBACK_COLOR = '#888888';

// Première couleur du thème encore absente de la palette.
function suggestColor(theme: Theme, palette: string[]): string {
  return theme.couleurs.find((c) => HEX.test(c) && !palette.includes(c)) ?? FALLBACK_COLOR;
}

type Busy = 'save' | 'refine' | 'regenerate' | null;

export function SceneDetails({
  jobId,
  scene,
  theme,
  finished,
  onChanged,
}: {
  jobId: string;
  scene: Scene;
  theme: Theme;
  finished: boolean;
  onChanged: () => void;
}) {
  const [description, setDescription] = useState(scene.description);
  const [duree, setDuree] = useState(scene.duree);
  const [palette, setPalette] = useState<string[]>(scene.palette ?? []);
  const [proposal, setProposal] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const savedPalette = scene.palette ?? [];
  const dirty =
    description.trim() !== scene.description ||
    duree !== scene.duree ||
    palette.length !== savedPalette.length ||
    palette.some((c, i) => c !== savedPalette[i]);
  const canApply = finished && busy === null && dirty && description.trim().length > 0;
  const canRegenerate = finished && busy === null && !dirty;

  // Chaque action passe par run : un seul appel à la fois, et l'erreur s'affiche au même endroit.
  const run = async (kind: Busy, action: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const apply = () =>
    run('save', async () => {
      await updateScene(jobId, scene.id, { description: description.trim(), duree, palette });
      onChanged();
    });

  const refine = () =>
    run('refine', async () => {
      setProposal(null);
      const { description: refined } = await refineScene(jobId, scene.id, description.trim());
      setProposal(refined);
    });

  const regenerate = () =>
    run('regenerate', async () => {
      await regenerateScene(jobId, scene.id);
      setConfirming(false);
      onChanged();
    });

  return (
    <aside className="editor-details">
      <h4>Titre</h4>
      <p>{scene.titre}</p>

      <h4>
        <label htmlFor="scene-description">Description</label>
      </h4>
      <textarea
        id="scene-description"
        className="scene-description"
        rows={5}
        maxLength={DESCRIPTION_MAX}
        value={description}
        disabled={busy !== null}
        onChange={(e) => setDescription(e.target.value)}
      />
      <div className="field-row">
        <span className="muted small">
          {description.length} / {DESCRIPTION_MAX}
        </span>
        <button
          type="button"
          className="secondary"
          disabled={busy !== null || description.trim().length === 0}
          onClick={refine}
        >
          {busy === 'refine' ? 'Affinage…' : 'Affiner le prompt visuel'}
        </button>
      </div>

      {proposal && (
        <div className="proposal">
          <p className="muted small">Proposition d’affinage</p>
          <p>{proposal}</p>
          <p className="muted small">« Remplacer » met la proposition dans le champ ; cliquez sur Appliquer pour la sauver.</p>
          <div className="modal-actions">
            <button
              type="button"
              onClick={() => {
                setDescription(proposal);
                setProposal(null);
              }}
            >
              Remplacer
            </button>
            <button type="button" className="secondary" onClick={() => setProposal(null)}>
              Ignorer
            </button>
          </div>
        </div>
      )}

      <h4>
        <label htmlFor="scene-duree">Durée : {duree} sec</label>
      </h4>
      <input
        id="scene-duree"
        type="range"
        min={DUREE_MIN}
        max={Math.max(DUREE_MAX, scene.duree)}
        step={1}
        value={duree}
        disabled={busy !== null}
        onChange={(e) => setDuree(Number(e.target.value))}
      />

      <h4>Couleurs (2 max)</h4>
      {palette.length === 0 && <p className="muted small">Aucune : la scène suit les couleurs du thème.</p>}
      {palette.map((color, i) => (
        <div className="palette-row" key={i}>
          <input
            type="color"
            aria-label={`Couleur ${i + 1}`}
            value={color}
            disabled={busy !== null}
            onChange={(e) => setPalette(palette.map((c, j) => (j === i ? e.target.value : c)))}
          />
          <span className="muted small">{color}</span>
          <button
            type="button"
            className="secondary"
            disabled={busy !== null}
            onClick={() => setPalette(palette.filter((_, j) => j !== i))}
          >
            Retirer
          </button>
        </div>
      ))}
      {palette.length < PALETTE_MAX && (
        <button
          type="button"
          className="secondary palette-add"
          disabled={busy !== null}
          onClick={() => setPalette([...palette, suggestColor(theme, palette)])}
        >
          Ajouter une couleur
        </button>
      )}

      <h4>Animation</h4>
      <p>{scene.animation}</p>

      <div className="apply-row">
        <button type="button" disabled={!canApply} onClick={apply}>
          {busy === 'save' ? 'Enregistrement…' : 'Appliquer'}
        </button>
        {!finished ? (
          <span className="muted small">Modifications disponibles une fois la génération terminée.</span>
        ) : (
          dirty && <span className="muted small">Les changements s’appliquent à la prochaine régénération de la maquette.</span>
        )}
      </div>

      <div className="regenerate-row">
        <button
          type="button"
          className="secondary"
          disabled={!canRegenerate}
          title={dirty ? 'Appliquez d’abord vos modifications' : undefined}
          onClick={() => setConfirming(true)}
        >
          Régénérer la maquette
        </button>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {confirming && (
        <div className="modal-backdrop">
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="regenerate-title"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setConfirming(false);
              }
            }}
          >
            <h3 id="regenerate-title">Régénérer la maquette ?</h3>
            <p>
              La maquette actuelle de cette scène sera remplacée. Le titre, la description, la durée et les couleurs sont
              conservés.
            </p>
            <div className="modal-actions">
              <button type="button" className="secondary" autoFocus onClick={() => setConfirming(false)}>
                Annuler
              </button>
              <button type="button" disabled={busy !== null} onClick={regenerate}>
                {busy === 'regenerate' ? 'Lancement…' : 'Régénérer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
