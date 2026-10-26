import { useEffect, useRef, useState } from 'react';
import Card from '@sparks/ui/Card';
import { errorMessage, refineScene, regenerateScene, updateScene, type Scene, type Theme } from '../api.ts';
import { isSceneDirty, regenerateBlockReason, saveStatusLabel } from '../sceneEdit.ts';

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

const DUREE_PRESETS = [5, 8, 12, 15, 20];

const HEAD = 'flex items-center justify-between gap-2';
const CARD_TITLE = 'text-[0.8rem] font-semibold uppercase tracking-[0.04em] text-fg-2';

// Partie gauche du rail remplie jusqu'à la valeur courante.
function sliderFill(value: number, min: number, max: number): string {
  const pct = ((value - min) / (max - min)) * 100;
  return `linear-gradient(90deg, var(--accent) ${pct}%, var(--hairline) ${pct}%)`;
}

type Busy = 'save' | 'refine' | 'regenerate' | null;

// Le brouillon reste local ; seule une valeur hexadécimale complète remonte à la palette.
function PaletteHexInput({
  color,
  disabled,
  onValid,
}: {
  color: string;
  disabled: boolean;
  onValid: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(color);
  // Resynchronise quand la couleur sauvée change (picker, ou suppression d’une couleur qui décale les index).
  useEffect(() => setDraft(color), [color]);
  return (
    <input
      type="text"
      aria-label="Couleur hexadécimale"
      className="w-24 font-mono text-sm"
      value={draft}
      maxLength={7}
      disabled={disabled}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        if (HEX.test(text)) onValid(text.toLowerCase());
      }}
    />
  );
}

export function SceneDetails({
  jobId,
  scene,
  theme,
  finished,
  onChanged,
  onDirtyChange,
}: {
  jobId: string;
  scene: Scene;
  theme: Theme;
  finished: boolean;
  onChanged: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [description, setDescription] = useState(scene.description);
  const [duree, setDuree] = useState(scene.duree);
  const [palette, setPalette] = useState<string[]>(scene.palette ?? []);
  const [proposal, setProposal] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (confirming && !d.open) d.showModal();
    if (!confirming && d.open) d.close();
  }, [confirming]);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const dirty = isSceneDirty(scene, { description: description.trim(), duree, palette });
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const canApply = finished && busy === null && dirty && description.trim().length > 0;
  const canRegenerate = finished && busy === null && !dirty;
  const regenerateReason = regenerateBlockReason(dirty, finished);
  const dureeMax = Math.max(DUREE_MAX, scene.duree);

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
    <aside className="flex flex-col gap-3">
      <Card>
        <div className={HEAD}>
          <span className={CARD_TITLE}>Titre de la scène</span>
        </div>
        <p className="m-0 text-fg">{scene.titre}</p>
              </Card>

              <Card>
        <div className={HEAD}>
          <label htmlFor="scene-description" className={CARD_TITLE}>
            Description / Prompt visuel
          </label>
          <span id="scene-description-count" className="text-xs tabular-nums text-fg-2">
            {description.length} / {DESCRIPTION_MAX}
          </span>
        </div>
        <textarea
          id="scene-description"
          className="scene-description"
          rows={5}
          maxLength={DESCRIPTION_MAX}
          aria-describedby="scene-description-count"
          value={description}
          disabled={busy !== null}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canApply) apply();
          }}
        />
        <div className="h-1 overflow-hidden rounded-full bg-raised" aria-hidden="true">
          <span className="block h-full bg-accent" style={{ width: `${(description.length / DESCRIPTION_MAX) * 100}%` }} />
        </div>
        <div className="field-row">
          <button
            type="button"
            className="secondary refine-button"
            disabled={busy !== null || description.trim().length === 0}
            onClick={refine}
          >
            <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true" />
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
      </Card>

      <Card>
        <div className={HEAD}>
          <label htmlFor="scene-duree" className={CARD_TITLE}>
            Durée de la scène
          </label>
          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-text">{duree} sec</span>
        </div>
        <input
          id="scene-duree"
          type="range"
          className="m-0 w-full"
          min={DUREE_MIN}
          max={dureeMax}
          step={1}
          value={duree}
          disabled={busy !== null}
          style={{ background: sliderFill(duree, DUREE_MIN, dureeMax) }}
          onChange={(e) => setDuree(Number(e.target.value))}
        />
        <div className="duration-presets flex flex-wrap items-center gap-2">
          {DUREE_PRESETS.filter((p) => p >= DUREE_MIN && p <= dureeMax).map((p) => (
            <button
              key={p}
              type="button"
              className={`chip${p === duree ? ' active' : ''}`}
              disabled={busy !== null}
              onClick={() => setDuree(p)}
            >
              {p}s
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <div className={HEAD}>
          <span className={CARD_TITLE}>Couleurs d’accentuation</span>
          <span className="muted small">{PALETTE_MAX} max</span>
        </div>
        {palette.length === 0 && (
          <p className="muted small">Aucune couleur spécifique : la scène suit la palette du thème.</p>
        )}
        {palette.map((color, i) => (
          <div className="palette-row" key={i}>
            <input
              type="color"
              aria-label={`Couleur ${i + 1}`}
              value={color}
              disabled={busy !== null}
              onChange={(e) => setPalette(palette.map((c, j) => (j === i ? e.target.value : c)))}
            />
            <PaletteHexInput
              color={color}
              disabled={busy !== null}
              onValid={(hex) => setPalette(palette.map((c, j) => (j === i ? hex : c)))}
            />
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
            <i className="fa-solid fa-plus" aria-hidden="true" /> Ajouter une couleur
          </button>
        )}
      </Card>

      <Card>
        <div className={HEAD}>
          <span className={CARD_TITLE}>Transition générée par l’IA</span>
        </div>
        <div className="flex flex-col gap-1 rounded-xl border border-line bg-field p-3">
          <span className="muted small">Script de transition</span>
          <p className="m-0 text-sm text-fg-2">{scene.animation}</p>
        </div>
                </Card>

      <div className="apply-row">
        <button type="button" disabled={!canApply} onClick={apply}>
          {busy === 'save' ? 'Enregistrement…' : 'Appliquer'}
        </button>
        <span role="status" className="muted small">{saveStatusLabel(dirty, finished)}</span>
      </div>

      {error && (
        <p ref={errorRef} tabIndex={-1} className="alert" role="alert">
          {error}
        </p>
      )}

      <div className="regenerate-row">
        <button
          type="button"
          className="secondary"
          disabled={!canRegenerate}
          aria-describedby={regenerateReason ? 'regenerate-reason' : undefined}
          onClick={() => setConfirming(true)}
        >
          Régénérer la maquette
        </button>
        {regenerateReason && (
          <p id="regenerate-reason" className="muted small m-0">{regenerateReason}</p>
        )}
      </div>

      <dialog ref={dialogRef} className="modal" aria-labelledby="regenerate-title" onClose={() => setConfirming(false)}>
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
      </dialog>
    </aside>
  );
}
