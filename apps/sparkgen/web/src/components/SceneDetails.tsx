import { useEffect, useRef, useState, type ReactNode } from 'react';
import Card from '@sparks/ui/Card';
import {
  errorMessage,
  refineScene,
  regenerateScene,
  updateScene,
  type Scene,
  type SceneChanges,
} from '../api.ts';
import { isSceneDirty, regenerateBlockReason, saveStatusLabel } from '../sceneEdit.ts';

// Miroir de STORYBOARD_LIMITS et de validateScene (server/storyboard.mjs) : le serveur reste la référence.
const DESCRIPTION_MAX = 1000;

const DUREE_PRESETS = [5, 8, 12, 15, 20];

const HEAD = 'flex items-center justify-between gap-2';
const CARD_TITLE = 'text-[0.8rem] font-semibold uppercase tracking-[0.04em] text-fg-2';

type Busy = 'save' | 'regenerate' | null;

type RefineResult = { description: string; duree?: number; choix?: string[] };
type RefineKeep = { description: boolean; duree: boolean; choix: boolean };
type Refinement = {
  status: 'loading' | 'ready' | 'error';
  result?: RefineResult;
  suggestion?: RefineResult;
  error?: string;
  keep: RefineKeep;
  regenerate: boolean;
  saving: boolean;
};

const DEFAULT_KEEP: RefineKeep = { description: true, duree: true, choix: true };

function proposedChanges(
  p: RefineResult | undefined,
  description: string,
  duree: number,
  currentLabels: string[],
) {
  const descriptionChanged = !!p && p.description.trim() !== description;
  const choixChanged =
    !!p?.choix &&
    (p.choix.length !== currentLabels.length || p.choix.some((l, i) => l !== currentLabels[i]));
  const dureeChanged = p?.duree !== undefined && p.duree !== duree;
  return { descriptionChanged, choixChanged, dureeChanged };
}

export function SceneDetails({
  jobId,
  scene,
  finished,
  editable,
  onChanged,
  onDirtyChange,
  actions,
}: {
  jobId: string;
  scene: Scene;
  finished: boolean;
  editable: boolean;
  onChanged: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  // Bloc d'actions affiché au-dessus de Appliquer et Régénérer.
  actions?: ReactNode;
}) {
  const [description, setDescription] = useState(scene.description);
  const [duree, setDuree] = useState(scene.duree);
  const palette = scene.palette ?? [];
  const [refinement, setRefinement] = useState<Refinement | null>(null);
  const refineSeq = useRef(0);
  const refineOpen = refinement !== null;
  const [refining, setRefining] = useState(false);
  const refineRef = useRef<HTMLDialogElement>(null);
  const [refineClosing, setRefineClosing] = useState(false);
  useEffect(() => {
    const d = refineRef.current;
    if (!d) return;
    if (refineOpen && !d.open) d.showModal();
    if (!refineOpen && d.open) d.close();
  }, [refineOpen]);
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
  const canApply = editable && busy === null && dirty && description.trim().length > 0;

  const hasPreview = !!scene.html;
  const canRegenerate = finished && busy === null && !dirty;
  const regenerateReason = regenerateBlockReason(dirty, finished);
  const durationOptions = [...new Set([...DUREE_PRESETS, scene.duree])].sort((a, b) => a - b);

  // Comparé au formulaire : l'affinage part de ce texte et de cette durée.
  const proposed = refinement?.result;
  const currentLabels = (scene.choix ?? []).map((c) => c.libelle);
  const { descriptionChanged, choixChanged, dureeChanged } = proposedChanges(
    proposed,
    description.trim(),
    duree,
    currentLabels,
  );
  const keptAny =
    (descriptionChanged && !!refinement?.keep.description) ||
    (choixChanged && !!refinement?.keep.choix) ||
    (dureeChanged && !!refinement?.keep.duree);
  const keptCount = [
    descriptionChanged && refinement?.keep.description,
    choixChanged && refinement?.keep.choix,
    dureeChanged && refinement?.keep.duree,
  ].filter(Boolean).length;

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
      const changes: SceneChanges = { description: description.trim(), duree, palette };
      await updateScene(jobId, scene.id, changes);
      onChanged();
    });

  // La modale ne s'ouvre que s'il y a une modification à valider, ou une erreur à signaler.
  const refine = async () => {
    const seq = ++refineSeq.current;
    setError(null);
    setRefining(true);
    setRefinement((prev) => prev && { ...prev, status: 'loading', error: undefined });
    try {
      const result = await refineScene(jobId, scene.id, description.trim());
      if (seq !== refineSeq.current) return;
      const c = proposedChanges(result, description.trim(), duree, currentLabels);
      if (!c.descriptionChanged && !c.choixChanged && !c.dureeChanged) {
        setRefinement(null);
        return;
      }
      setRefinement({ status: 'ready', result, suggestion: result, keep: DEFAULT_KEEP, regenerate: false, saving: false });
    } catch (e) {
      if (seq !== refineSeq.current) return;
      setRefinement((prev) => ({
        status: 'error',
        error: errorMessage(e),
        keep: prev?.keep ?? DEFAULT_KEEP,
        regenerate: prev?.regenerate ?? false,
        saving: false,
      }));
    } finally {
      setRefining(false);
    }
  };

  // Incrémenter le compteur ignore la réponse d'un affinage encore en cours.
  // La sortie joue son animation (160 ms, cf. .refine-modal) avant le vrai close().
  const closeRefinement = () => {
    refineSeq.current++;
    const d = refineRef.current;
    if (!d?.open) {
      setRefinement(null);
      return;
    }
    setRefineClosing(true);
    window.setTimeout(() => {
      d.close();
      refineClosed();
    }, 160);
  };

  const refineClosed = () => {
    setRefineClosing(false);
    setRefinement(null);
  };

  const setKeep = (key: keyof RefineKeep, value: boolean) =>
    setRefinement((prev) => prev && { ...prev, keep: { ...prev.keep, [key]: value } });

  const editProposal = (patch: Partial<RefineResult>) =>
    setRefinement((prev) => (prev?.result ? { ...prev, result: { ...prev.result, ...patch } } : prev));

  const confirmRefinement = async () => {
    if (!refinement?.result) return;
    const { result, keep, regenerate } = refinement;
    const changes: SceneChanges = {};
    if (descriptionChanged && keep.description) changes.description = result.description.trim();
    if (dureeChanged && keep.duree) changes.duree = result.duree;
    if (choixChanged && keep.choix && result.choix) {
      changes.choix = result.choix.map((libelle, i) => ({ libelle, cible: scene.choix?.[i]?.cible ?? null }));
    }
    if (Object.keys(changes).length === 0) return;
    setRefinement((prev) => prev && { ...prev, saving: true });
    try {
      await updateScene(jobId, scene.id, changes);
      if (changes.description !== undefined) setDescription(changes.description);
      if (changes.duree !== undefined) setDuree(changes.duree);
      onChanged();
      if (regenerate && finished) await regenerateScene(jobId, scene.id);
      closeRefinement();
      onChanged();
    } catch (e) {
      setRefinement((prev) => prev && { ...prev, saving: false, error: errorMessage(e) });
    }
  };

  const regenerate = () =>
    run('regenerate', async () => {
      await regenerateScene(jobId, scene.id);
      setConfirming(false);
      onChanged();
    });

  return (
    <aside className="flex flex-col gap-3">
      {actions}

      <section className="flex flex-col gap-2">
        <h3 className="m-0 text-base font-semibold leading-snug text-fg">{scene.titre}</h3>

        <div className={HEAD}>
          <label htmlFor="scene-description" className="text-sm font-medium text-fg-2">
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
        <div className="field-row">
          <button
            type="button"
            className="secondary refine-button"
            disabled={busy !== null || refining || refineOpen || description.trim().length === 0}
            onClick={refine}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
              <path d="M20 3v4M22 5h-4M4 17v2M5 18H3" />
            </svg>
            Affiner le prompt visuel
          </button>
        </div>
      </section>

      <section className="flex flex-nowrap items-center justify-between gap-2">
        <span id="scene-duree-label" className="text-sm font-medium text-fg-2">
          Durée
        </span>
        <div role="group" aria-labelledby="scene-duree-label" className="duration-presets flex flex-nowrap items-center gap-1">
          {durationOptions.map((p) => (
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
      </section>

      {error && (
        <p ref={errorRef} tabIndex={-1} className="alert" role="alert">
          {error}
        </p>
      )}

      <div className="scene-footer">
        <div className="apply-row">
          <button type="button" disabled={!canApply} onClick={apply}>
            {busy === 'save' ? 'Enregistrement…' : 'Appliquer'}
          </button>
          <span role="status" className="muted small">{saveStatusLabel(dirty, editable)}</span>
        </div>

        <div className="regenerate-row">
          <button
            type="button"
            className="secondary"
            disabled={!canRegenerate}
            aria-describedby={regenerateReason ? 'regenerate-reason' : undefined}
            onClick={hasPreview ? () => setConfirming(true) : regenerate}
          >
            {hasPreview ? 'Régénérer la maquette' : 'Générer la maquette'}
          </button>
          {regenerateReason && (
            <p id="regenerate-reason" className="muted small m-0">{regenerateReason}</p>
          )}
        </div>
      </div>

      <dialog
        ref={refineRef}
        className="modal refine-modal"
        aria-labelledby="refine-title"
        data-state={refineClosing ? 'closing' : undefined}
        onCancel={(e) => {
          e.preventDefault();
          closeRefinement();
        }}
        onClose={refineClosed}
      >
        <header className="refine-head">
          <div className="refine-title-block">
            <span className="refine-pill">Validation du prompt</span>
            <h3 id="refine-title">Affiner le prompt visuel</h3>
            <p className="refine-sub">Vérifiez les modifications générées avant de relancer le rendu.</p>
          </div>
          <button type="button" className="refine-close" aria-label="Fermer la boîte de dialogue" title="Fermer" onClick={closeRefinement}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className="refine-body">
          {refinement?.status === 'loading' && (
            <p role="status" className="refine-thinking flex items-center gap-2 m-0">
              <span className="refine-dot" aria-hidden="true" />
              L’IA réfléchit…
            </p>
          )}

          {refinement?.status === 'error' && (
            <p className="alert" role="alert">{refinement.error}</p>
          )}

          {refinement?.status === 'ready' && proposed && (
            <>
              {descriptionChanged && (
                <section className="refine-card">
                  <div className="refine-card-head">
                    <label className="refine-option">
                      <input
                        type="checkbox"
                        checked={refinement.keep.description}
                        onChange={(e) => setKeep('description', e.target.checked)}
                      />
                      <span className="refine-card-title">Description principale</span>
                    </label>
                  </div>
                  <div className="refine-compare">
                    <div className="refine-col">
                      <span className="refine-col-label">Actuel</span>
                      <p className="refine-col-text">{description.trim() || '—'}</p>
                    </div>
                    <div className="refine-col refine-col-new">
                      <span className="refine-col-label">Proposé</span>
                      <textarea
                        className="refine-textarea"
                        rows={3}
                        aria-label="Description proposée"
                        value={proposed.description}
                        onChange={(e) => editProposal({ description: e.target.value })}
                      />
                    </div>
                  </div>
                </section>
              )}

              {choixChanged && (
                <section className="refine-card">
                  <div className="refine-card-head">
                    <label className="refine-option">
                      <input
                        type="checkbox"
                        checked={refinement.keep.choix}
                        onChange={(e) => setKeep('choix', e.target.checked)}
                      />
                      <span className="refine-card-title">Choix</span>
                    </label>
                  </div>
                  <div className="refine-compare">
                    <div className="refine-col">
                      <span className="refine-col-label">Actuel</span>
                      <ul className="refine-choices is-muted">
                        {currentLabels.map((libelle, i) => (
                          <li key={i}>{libelle}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="refine-col refine-col-new">
                      <span className="refine-col-label">Proposé</span>
                      <ul className="refine-choices">
                        {proposed.choix?.map((libelle, i) => (
                          <li key={i}>{libelle}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </section>
              )}

              {dureeChanged && (
                <section className="refine-card">
                  <div className="refine-card-head">
                    <label className="refine-option">
                      <input
                        type="checkbox"
                        checked={refinement.keep.duree}
                        onChange={(e) => setKeep('duree', e.target.checked)}
                      />
                      <span className="refine-card-title">Durée</span>
                    </label>
                  </div>
                  <p className="refine-duree m-0">
                    {duree} s <span aria-hidden="true">→</span> <strong>{proposed.duree} s</strong>
                  </p>
                </section>
              )}

              {finished && (
                <section className="refine-options" aria-label="Options d’application">
                  <p className="refine-section-label">Options d’application</p>
                <label className="refine-toggle-card">
                  <span className="refine-toggle-text">
                    <span className="refine-toggle-title">Régénérer la maquette après avoir confirmé les changements</span>
                    <span className="refine-toggle-hint">Relance la synthèse visuelle de la scène une fois les changements appliqués.</span>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="refine-switch"
                    checked={refinement.regenerate}
                    onChange={(e) => setRefinement((prev) => prev && { ...prev, regenerate: e.target.checked })}
                  />
                </label>
                </section>
              )}
            </>
          )}

          {refinement?.status === 'ready' && refinement.error && (
            <p className="alert" role="alert">{refinement.error}</p>
          )}
        </div>

        <footer className="refine-footer">
          <div className="refine-status">
            {refinement?.status === 'ready' && keptCount > 0 && (
              <span className="refine-ping" aria-hidden="true">
                <span className="refine-ping-ring" />
                <span className="refine-ping-core" />
              </span>
            )}
            <span role="status" className="refine-count">
              {refinement?.status !== 'ready'
                ? ''
                : keptCount > 0
                  ? `${keptCount} modification${keptCount > 1 ? 's' : ''} prête${keptCount > 1 ? 's' : ''}`
                  : 'Aucune modification sélectionnée'}
            </span>
          </div>
          <div className="modal-actions">
            <button type="button" className="secondary" onClick={closeRefinement} disabled={refinement?.saving}>
              Annuler
            </button>
            {refinement?.status === 'ready' && (
              <button type="button" className="refine-validate" disabled={refinement.saving || !keptAny} onClick={confirmRefinement}>
                <span>{refinement.saving ? 'Application…' : 'Valider les changements'}</span>
                {!refinement.saving && (
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                )}
              </button>
            )}
            {refinement?.status === 'error' && (
              <button type="button" disabled={refining} onClick={() => void refine()}>
                Réessayer
              </button>
            )}
          </div>
        </footer>
      </dialog>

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
