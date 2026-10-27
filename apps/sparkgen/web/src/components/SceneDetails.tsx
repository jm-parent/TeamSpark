import { useEffect, useRef, useState } from 'react';
import Card from '@sparks/ui/Card';
import {
  CHOIX_MAX,
  CHOIX_MIN,
  errorMessage,
  refineScene,
  regenerateScene,
  updateScene,
  type Scene,
  type SceneChanges,
  type Sortie,
  type Theme,
} from '../api.ts';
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

// Valeur du select « suivant » : '' = scène suivante dans la liste, FIN = fin de l'histoire, sinon id de scène ou de fin.
const FIN = '__fin__';
const suivantValue = (v: string | null | undefined): string => (v === undefined ? '' : v === null ? FIN : v);
// Choix éditables d'une scène interactive ; une scène classique part de deux choix vides.
const choixOf = (scene: Scene): { libelle: string; cible: string }[] =>
  scene.choix?.map((c) => ({ libelle: c.libelle, cible: c.cible ?? '' })) ?? [
    { libelle: '', cible: '' },
    { libelle: '', cible: '' },
  ];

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
  scenes,
  sorties,
  theme,
  finished,
  editable,
  onChanged,
  onDirtyChange,
}: {
  jobId: string;
  scene: Scene;
  scenes: Scene[];
  sorties: Sortie[];
  theme: Theme;
  finished: boolean;
  editable: boolean;
  onChanged: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [description, setDescription] = useState(scene.description);
  const [duree, setDuree] = useState(scene.duree);
  const [palette, setPalette] = useState<string[]>(scene.palette ?? []);
  const [type, setType] = useState<'scene' | 'interactive'>(scene.type ?? 'scene');
  const [choix, setChoix] = useState<{ libelle: string; cible: string }[]>(choixOf(scene));
  const [suivant, setSuivant] = useState(suivantValue(scene.suivant));
  // Le type, les choix et le lien peuvent changer hors du formulaire (menu du timeline) : on repart de la scène enregistrée.
  const structure = JSON.stringify([scene.type ?? 'scene', scene.choix ?? null, scene.suivant ?? null]);
  const structureRef = useRef(structure);
  useEffect(() => {
    if (structureRef.current === structure) return;
    structureRef.current = structure;
    setType(scene.type ?? 'scene');
    setChoix(choixOf(scene));
    setSuivant(suivantValue(scene.suivant));
  }, [structure, scene]);
  const [proposal, setProposal] = useState<{ description: string; choix?: string[] } | null>(null);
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

  const savedChoix = scene.choix ?? [];
  const choixDirty = choix.some(
    (c, i) => c.libelle.trim() !== (savedChoix[i]?.libelle ?? '') || c.cible !== (savedChoix[i]?.cible ?? ''),
  );
  const parcoursDirty =
    type !== (scene.type ?? 'scene') || (type === 'interactive' ? choixDirty : suivant !== suivantValue(scene.suivant));
  const parcoursValid = type !== 'interactive' || choix.every((c) => c.libelle.trim().length > 0);
  const dirty = isSceneDirty(scene, { description: description.trim(), duree, palette }) || parcoursDirty;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const canApply = editable && busy === null && dirty && description.trim().length > 0 && parcoursValid;

  // Cibles possibles : les autres scènes et les fins.
  const cibles = [
    ...scenes.filter((s) => s.id !== scene.id).map((s) => ({ id: s.id, label: s.titre || s.id })),
    ...sorties.map((o) => ({ id: o.id, label: `Fin : ${o.titre || o.id}` })),
  ];
  const hasPreview = !!scene.html;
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
      const changes: SceneChanges = { description: description.trim(), duree, palette, type };
      if (type === 'interactive') {
        changes.choix = choix.map((c) => ({ libelle: c.libelle.trim(), cible: c.cible || null }));
      } else {
        changes.suivant = suivant === FIN ? null : suivant;
      }
      await updateScene(jobId, scene.id, changes);
      onChanged();
    });

  const refine = () =>
    run('refine', async () => {
      setProposal(null);
      const refined = await refineScene(jobId, scene.id, description.trim());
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
            <p>{proposal.description}</p>
            {proposal.choix && (
              <>
                <p className="muted small">Choix proposés</p>
                <ul>
                  {proposal.choix.map((libelle, i) => (
                    <li key={i}>{libelle}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="muted small">« Remplacer » met la proposition dans le formulaire ; cliquez sur Appliquer pour la sauver.</p>
            <div className="modal-actions">
              <button
                type="button"
                onClick={() => {
                  setDescription(proposal.description);
                  // Les libellés changent, les cibles déjà choisies sont gardées par position.
                  if (proposal.choix) setChoix((prev) => proposal.choix!.map((libelle, i) => ({ libelle, cible: prev[i]?.cible ?? '' })));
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
          <span className={CARD_TITLE}>Parcours</span>
        </div>
        <div className="flex gap-2" role="group" aria-label="Type de scène">
          <button
            type="button"
            className={`chip${type === 'scene' ? ' active' : ''}`}
            aria-pressed={type === 'scene'}
            disabled={busy !== null}
            onClick={() => setType('scene')}
          >
            Scène
          </button>
          <button
            type="button"
            className={`chip${type === 'interactive' ? ' active' : ''}`}
            aria-pressed={type === 'interactive'}
            disabled={busy !== null}
            onClick={() => setType('interactive')}
          >
            Interactive
          </button>
        </div>

        {type === 'interactive' ? (
          <>
            <p className="muted small">
              Le lecteur affiche ces {choix.length} choix, puis enchaîne sur la suite choisie ({CHOIX_MIN} à {CHOIX_MAX} choix).
            </p>
            {choix.map((c, i) => (
              <div className="flex flex-col gap-1" key={i}>
                <div className="flex items-center justify-between gap-2">
                  <label className="muted small" htmlFor={`choix-libelle-${i}`}>
                    Choix {i + 1}
                  </label>
                  {choix.length > CHOIX_MIN && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy !== null}
                      onClick={() => setChoix(choix.filter((_, j) => j !== i))}
                    >
                      Retirer
                    </button>
                  )}
                </div>
                <input
                  id={`choix-libelle-${i}`}
                  type="text"
                  value={c.libelle}
                  disabled={busy !== null}
                  onChange={(e) => setChoix(choix.map((x, j) => (j === i ? { ...x, libelle: e.target.value } : x)))}
                />
                <select
                  aria-label={`Suite du choix ${i + 1}`}
                  value={c.cible}
                  disabled={busy !== null}
                  onChange={(e) => setChoix(choix.map((x, j) => (j === i ? { ...x, cible: e.target.value } : x)))}
                >
                  <option value="">Choisir la suite…</option>
                  {cibles.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            {choix.length < CHOIX_MAX && (
              <button
                type="button"
                className="secondary"
                disabled={busy !== null}
                onClick={() => setChoix([...choix, { libelle: '', cible: '' }])}
              >
                <i className="fa-solid fa-plus" aria-hidden="true" /> Ajouter un choix
              </button>
            )}
          </>
        ) : (
          <div className="flex flex-col gap-1">
            <label className="muted small" htmlFor="scene-suivant">
              Après cette scène
            </label>
            <select id="scene-suivant" value={suivant} disabled={busy !== null} onChange={(e) => setSuivant(e.target.value)}>
              <option value="">Scène suivante dans la liste</option>
              <option value={FIN}>Fin de l’histoire</option>
              {cibles.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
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
        <span role="status" className="muted small">{saveStatusLabel(dirty, editable)}</span>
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
          onClick={hasPreview ? () => setConfirming(true) : regenerate}
        >
          {hasPreview ? 'Régénérer la maquette' : 'Générer la maquette'}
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
