import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import Card from '@sparks/ui/Card';
import { deleteScene, duplicateScene, errorMessage, insertScene, regenerateScene, reorderScenes, updateSorties, type Scene, type Sortie, type Storyboard, type Theme } from '../api.ts';
import { confirmSceneSwitch, moveSceneId, neighbourSceneId } from '../sceneNavigation.ts';
import { SceneDetails } from '../components/SceneDetails.tsx';
import { ScenePreview } from '../components/ScenePreview.tsx';
import { Mascot } from '../mascot/Mascot.tsx';
import type { MascotSignal } from '../mascot/mood.ts';
import { StoryboardWaiting } from './StoryboardWaiting.tsx';
import { StoryboardTimelineScreen } from './StoryboardTimelineScreen.tsx';
import { stripColumns } from '../timelineGraph.ts';
import { useJob } from '../useJob.ts';


// Miroir de STORYBOARD_LIMITS.scenesMax (server/storyboard.mjs).
const SCENES_MAX = 12;

const LOADER_STEPS = [
  'Analyse intelligente du script...',
  'Génération de la palette & styles...',
  'Composition des scènes visuelles...',
  'Finalisation des wireframes interactifs...',
];

// Maquette de chargement reprise de l'export Stitch ; ses styles sont dans les classes .maquette-loader* de styles.css.
// Le loader est dessiné à taille fixe puis mis à l'échelle pour occuper 60 % de la zone (largeur et hauteur), en vignette comme en grand.
const LOADER_ZONE_RATIO = 0.6;

function PaintingLoader() {
  const [step, setStep] = useState(0);
  const [scale, setScale] = useState(1);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s + 1) % LOADER_STEPS.length), 1800);
    return () => clearInterval(id);
  }, []);

  // offsetWidth/offsetHeight ignorent le transform : on mesure la taille naturelle, pas la taille mise à l'échelle.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const zone = root?.parentElement;
    if (!root || !zone) return;
    const fit = () =>
      setScale(
        Math.min(
          (zone.clientWidth * LOADER_ZONE_RATIO) / root.offsetWidth,
          (zone.clientHeight * LOADER_ZONE_RATIO) / root.offsetHeight,
        ),
      );
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(zone);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="maquette-loader" role="status" ref={rootRef} style={{ transform: `scale(${scale})` }}>
      <div className="maquette-loader-card">
        <div className="maquette-loader-scan" />
        <div className="maquette-loader-head">
          <span className="maquette-loader-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="maquette-loader-file">scene_01.sparks</span>
          <span />
        </div>
        <div className="maquette-loader-body">
          <div className="maquette-loader-row">
            <span className="maquette-loader-bar maquette-loader-bar-title" />
            <span className="maquette-loader-tag" />
          </div>
          <div className="maquette-loader-grid">
            <div className="maquette-loader-asset">
              <span className="maquette-loader-icon" />
              <span className="maquette-loader-bar maquette-loader-bar-short" />
              <span className="maquette-loader-shimmer" />
            </div>
            <div className="maquette-loader-side">
              <span className="maquette-loader-note maquette-loader-note-amber" />
              <span className="maquette-loader-note maquette-loader-note-blue" />
            </div>
          </div>
        </div>
        <div className="maquette-loader-timeline">
          <span className="maquette-loader-dot" />
          <span className="maquette-loader-track">
            <span className="maquette-loader-fill" />
          </span>
          <span>00:06</span>
        </div>
      </div>
      <span className="maquette-loader-title">Maquette en cours…</span>
      <span key={step} className="maquette-loader-step">
        {LOADER_STEPS[step]}
      </span>
    </div>
  );
}

// La maquette, avec un bouton par-dessus pour la sélectionner : l'iframe ne reçoit donc aucun clic.
function SceneMedia({ scene, generating, small = false }: { scene: Scene; generating: boolean; small?: boolean }) {
  return (
    <div className="preview">
      {scene.html ? (
        <ScenePreview html={scene.html} title={scene.titre} />
      ) : (
        <div className={generating ? 'preview-placeholder painting' : 'preview-placeholder'}>
          {generating ? <PaintingLoader /> : scene.html ? 'Maquette indisponible' : 'Scène vide : éditez-la pour générer sa maquette'}
        </div>
      )}
    </div>
  );
}

function SceneEditor({
  jobId,
  scenes,
  sorties,
  scene,
  theme,
  generating,
  finished,
  editable,
  onSelect,
  onChanged,
  onInsert,
  onReorder,
  onDuplicate,
  onDelete,
  onDirtyChange,
  statusSlot,
}: {
  jobId: string;
  scenes: Scene[];
  sorties: Sortie[];
  scene: Scene;
  theme: Theme;
  generating: boolean;
  finished: boolean;
  editable: boolean;
  onSelect: (id: string) => void;
  onChanged: () => void;
  onInsert: (index: number) => void;
  onReorder: (ids: string[]) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  statusSlot?: ReactNode;
}) {
  const index = scenes.findIndex((s) => s.id === scene.id);
  const stripRef = useRef<HTMLOListElement>(null);
  // Ajout, glisser-déposer et suppression tant que le storyboard n'est pas figé (pendant la génération aussi). `dropAt` : position d'insertion visée (0 à n).
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const full = scenes.length >= SCENES_MAX;
  // Colonnes de la bande : les branches d'une interaction s'empilent dans la colonne suivante.
  const columns = useMemo(() => {
    const depths = stripColumns(scenes);
    const cols: number[][] = [];
    depths.forEach((d, i) => (cols[d] ??= []).push(i));
    return cols;
  }, [scenes]);

  // Une scène choisie au bout de la bande doit rester visible.
  useEffect(() => {
    stripRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [scene.id]);

  const dragOver = (e: DragEvent<HTMLLIElement>, at: number) => {
    if (dragId === null) return;
    e.preventDefault();
    setDropAt(at);
  };
  // Moitié gauche d'une scène : avant elle ; moitié droite : après elle.
  const cardDragOver = (e: DragEvent<HTMLLIElement>, i: number) => {
    const rect = e.currentTarget.getBoundingClientRect();
    dragOver(e, e.clientX < rect.left + rect.width / 2 ? i : i + 1);
  };
  const endDrag = () => {
    setDragId(null);
    setDropAt(null);
  };
  const drop = (e: DragEvent<HTMLLIElement>) => {
    e.preventDefault();
    const ids = scenes.map((s) => s.id);
    const next = dragId !== null && dropAt !== null ? moveSceneId(ids, dragId, dropAt) : ids;
    endDrag();
    if (next.some((id, i) => id !== ids[i])) onReorder(next);
  };
  const startDrag = (e: DragEvent<HTMLLIElement>, id: string) => {
    e.dataTransfer.effectAllowed = 'move';
    // Firefox n'entame le glisser que si des données sont posées.
    e.dataTransfer.setData('text/plain', id);
    setDragId(id);
  };

  return (
    <section className="editor">
      <div className="strip-row">
      <ol className="strip" ref={stripRef}>
        {columns.map((column, c) => (
          <li key={c} className="strip-col">
            <ol className="strip-stack">
              {column.map((i) => {
                const s = scenes[i];
                return (
                  <li
                    key={s.id}
                    className={[dragId === s.id && 'dragging', dropAt === i && 'drop-before'].filter(Boolean).join(' ') || undefined}
                    draggable={editable}
                    onDragStart={(e) => startDrag(e, s.id)}
                    onDragEnd={endDrag}
                    onDragOver={(e) => cardDragOver(e, i)}
                    onDrop={drop}
                  >
                    <button
                      type="button"
                      className={['strip-card', !s.html ? 'tl-empty' : s.type === 'interactive' ? 'tl-interactive' : 'tl-classic'].join(' ')}
                      aria-label={`Scène ${i + 1} : ${s.titre}`}
                      aria-pressed={s.id === scene.id}
                      onClick={() => onSelect(s.id)}
                    >
                      <span className="strip-card-kind">{s.type === 'interactive' ? 'Interaction' : 'Scène'}</span>
                      <span className="strip-card-title">{s.titre}</span>
                      <span className="strip-card-meta">Durée : {s.duree} sec</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </li>
        ))}
        {editable && (
          <li
            className={dropAt === scenes.length ? 'strip-end drop-before' : 'strip-end'}
            onDragOver={(e) => dragOver(e, scenes.length)}
            onDrop={drop}
          >
            {full ? (
              <span className="muted small">{SCENES_MAX} scènes maximum</span>
            ) : (
              <button
                type="button"
                className="strip-add"
                aria-label="Ajouter une scène à la fin"
                onClick={() => onInsert(scenes.length)}
              >
                +<span>Ajouter une scène</span>
              </button>
            )}
          </li>
        )}
      </ol>
      {statusSlot && <div className="strip-status">{statusSlot}</div>}
      </div>

      <div className="editor-bar">
        <span className="editor-head">
          <span className="tl-node-kind">{scene.type === 'interactive' ? 'Interaction' : 'Scène'}</span>
          <span className="tl-node-title">{scene.titre}</span>
        </span>
        <span className="duration-chip">{scene.duree} sec</span>
        <span className="muted small">
          Position {index + 1} sur {scenes.length}
        </span>
        <span className="spacer" />
        <button
          type="button"
          className="secondary"
          aria-label="Scène précédente"
          disabled={index <= 0}
          onClick={() => onSelect(scenes[index - 1].id)}
        >
          ←
        </button>
        <button
          type="button"
          className="secondary"
          aria-label="Scène suivante"
          disabled={index >= scenes.length - 1}
          onClick={() => onSelect(scenes[index + 1].id)}
        >
          →
        </button>
        <button
          type="button"
          className="secondary"
          disabled={!editable || full}
          title={full ? `${SCENES_MAX} scènes maximum` : undefined}
          onClick={() => onDuplicate(scene.id)}
        >
          Dupliquer
        </button>
        <button
          type="button"
          className="secondary danger"
          disabled={!editable || scenes.length <= 1}
          onClick={() => onDelete(scene.id)}
        >
          Supprimer
        </button>
      </div>

      <div className="editor-body">
        <div className="editor-preview">
          <SceneMedia scene={scene} generating={generating} />
        </div>
        <div className="editor-panel">
          <SceneDetails
            key={scene.id}
            jobId={jobId}
            scene={scene}
            finished={finished}
            editable={editable}
            onChanged={onChanged}
            onDirtyChange={onDirtyChange}
          />
        </div>
      </div>
    </section>
  );
}

// Fins de l'histoire (sorties). Sans `suivant`, la fin est une carte finale ; avec, elle rejoint une scène.
function SortiesEditor({
  jobId,
  scenes,
  sorties,
  onChanged,
}: {
  jobId: string;
  scenes: Scene[];
  sorties: Sortie[];
  onChanged: () => void;
}) {
  const [draft, setDraft] = useState<Sortie[]>(sorties);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(sorties);

  const add = () =>
    setDraft([...draft, { id: `fin-${Math.random().toString(36).slice(2, 8)}`, titre: `Fin ${draft.length + 1}` }]);
  const rename = (i: number, titre: string) => setDraft(draft.map((o, j) => (j === i ? { ...o, titre } : o)));
  const setSuivant = (i: number, value: string) =>
    setDraft(
      draft.map((o, j) => {
        if (j !== i) return o;
        const next: Sortie = { id: o.id, titre: o.titre };
        if (value) next.suivant = value;
        return next;
      }),
    );
  const remove = (i: number) => setDraft(draft.filter((_, j) => j !== i));

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await updateSorties(jobId, draft);
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[0.8rem] font-semibold uppercase tracking-[0.04em] text-fg-2">Fins de l’histoire</span>
        <button type="button" className="secondary" disabled={busy} onClick={add}>
          <i className="fa-solid fa-plus" aria-hidden="true" /> Ajouter une fin
        </button>
      </div>
      <p className="muted small">Une fin sans suite affiche une carte finale. Une fin peut aussi rejoindre une scène.</p>
      {draft.map((o, i) => (
        <div className="flex flex-col gap-1" key={o.id}>
          <input
            type="text"
            aria-label={`Titre de la fin ${i + 1}`}
            value={o.titre}
            disabled={busy}
            onChange={(e) => rename(i, e.target.value)}
          />
          <select
            aria-label={`Suite de la fin ${i + 1}`}
            value={o.suivant ?? ''}
            disabled={busy}
            onChange={(e) => setSuivant(i, e.target.value)}
          >
            <option value="">Carte finale (fin de l’histoire)</option>
            {scenes.map((s) => (
              <option key={s.id} value={s.id}>
                {`Rejoindre : ${s.titre || s.id}`}
              </option>
            ))}
          </select>
          <button type="button" className="secondary" disabled={busy} onClick={() => remove(i)}>
            Supprimer
          </button>
        </div>
      ))}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="apply-row">
        <button type="button" disabled={!dirty || busy} onClick={save}>
          {busy ? 'Enregistrement…' : 'Enregistrer les fins'}
        </button>
      </div>
    </Card>
  );
}

export function StoryboardScreen({ jobId, onLeave, onVideo }: { jobId: string; onLeave: () => void; onVideo: () => void }) {  // Incrémenté après chaque modification : relance la lecture du job (une régénération le repasse en cours).
  const [refreshKey, setRefreshKey] = useState(0);
  const { job, error, reload } = useJob(jobId, refreshKey);
  const [actionError, setActionError] = useState<string | null>(null);
  const storyboard = job?.storyboard;
  const finished = !!job && job.status !== 'queued' && job.status !== 'running';
  // Une fois la vidéo lancée, le storyboard est figé : l'édition est désactivée.
  const frozen = !!job?.frozen;
  const editable = finished && !frozen;
  const lastLog = [...(job?.events ?? [])].reverse().find((e) => e.type === 'log' || e.type === 'warning');
  // Le storyboard terminé reste silencieux : la mascotte ne réagit qu'à la génération en cours, à une erreur ou à une annulation.
  const mascotSignal: MascotSignal = !job
    ? 'idle'
    : job.status === 'queued' || job.status === 'running'
      ? 'working'
      : job.status === 'done'
        ? 'idle'
        : job.status;

  // Pas encore choisi : la première scène s'ouvre dès que le storyboard existe.
  const [choice, setChoice] = useState<string>();
  const selected = storyboard?.scenes.find((s) => s.id === choice) ?? storyboard?.scenes[0];
  const selectedId = selected?.id ?? null;
  // Modifications non enregistrées de la scène ouverte (remontées par SceneDetails).
  const [sceneDirty, setSceneDirty] = useState(false);
  // Éditeur de timeline (canevas) : vue par défaut dès que le storyboard existe, même pendant la génération.
  const [timeline, setTimeline] = useState(true);
  const [viewMotion, setViewMotion] = useState<'none' | 'to-timeline' | 'to-editor'>('none');
  const showTimeline = (value: boolean) => {
    if (value === timeline) return;
    // Passer à la timeline démonte l'éditeur : on demande avant de perdre les modifications.
    if (value && !confirmSceneSwitch(sceneDirty, () => window.confirm('Des modifications ne sont pas enregistrées. Quitter cette scène ?'))) return;
    if (value) setSceneDirty(false);
    setViewMotion(value ? 'to-timeline' : 'to-editor');
    setTimeline(value);
  };
  // Toute sélection d'une autre scène passe ici : les modifications non enregistrées sont perdues, on demande d'abord.
  const switchScene = useCallback(
    (id: string) => {
      if (id === selectedId) return;
      if (!confirmSceneSwitch(sceneDirty, () => window.confirm('Des modifications ne sont pas enregistrées. Quitter cette scène ?'))) return;
      setSceneDirty(false);
      setChoice(id);
    },
    [selectedId, sceneDirty],
  );

  // Les flèches passent d'une scène à l'autre.
  useEffect(() => {
    if (!storyboard || selectedId === null) return;
    const ids = storyboard.scenes.map((s) => s.id);
    const onKey = (e: KeyboardEvent) => {
      // Les champs de saisie et la popup de confirmation gèrent leurs propres touches.
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [role="dialog"]')) return;
      if (e.key === 'ArrowLeft') switchScene(neighbourSceneId(ids, selectedId, -1));
      else if (e.key === 'ArrowRight') switchScene(neighbourSceneId(ids, selectedId, 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [storyboard, selectedId, switchScene]);

  // Pendant la génération, l'annulation reste sur place ; la sortie passe par le fil d'ariane.
  const cancelButton = !finished ? (
    <button type="button" className="secondary" onClick={onLeave}>
      Annuler la génération
    </button>
  ) : null;
  // La nouvelle scène est ouverte dès que le storyboard relu la contient.
  const insert = async (index: number) => {
    setActionError(null);
    try {
      const { scene } = await insertScene(jobId, index);
      await reload();
      switchScene(scene.id);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Ajout de la scène impossible.');
    }
  };

  const reorder = async (ids: string[]) => {
    setActionError(null);
    try {
      await reorderScenes(jobId, ids);
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Réordonnancement impossible.');
    }
  };

  // Génère (ou régénère) la maquette d'une scène ; le suivi du job reprend via refreshKey.
  const generateMockup = async (sceneId: string) => {
    setActionError(null);
    try {
      await regenerateScene(jobId, sceneId);
      setRefreshKey((k) => k + 1);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Génération de la maquette impossible.');
    }
  };

  // La copie est ouverte dès que le storyboard relu la contient.
  const duplicate = async (sceneId: string) => {
    setActionError(null);
    try {
      const { scene } = await duplicateScene(jobId, sceneId);
      await reload();
      switchScene(scene.id);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Duplication de la scène impossible.');
    }
  };

  // Après suppression, la scène suivante (ou la précédente en fin de liste) s'ouvre si la scène supprimée était ouverte.
  const remove = async (sceneId: string) => {
    if (!storyboard || !window.confirm('Supprimer cette scène ?')) return;
    setActionError(null);
    const ids = storyboard.scenes.map((s) => s.id);
    const at = ids.indexOf(sceneId);
    const fallback = ids[at + 1] ?? ids[at - 1];
    try {
      await deleteScene(jobId, sceneId);
      await reload();
      if (selectedId === sceneId) {
        // La scène supprimée emporte ses modifications : la suivante s'ouvre sans demander.
        setSceneDirty(false);
        setChoice(fallback);
      }
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Suppression de la scène impossible.');
    }
  };

  if (finished && job.status !== 'done' && !storyboard) {
    return (
      <section className="panel">
        <Mascot signal={mascotSignal} />
        <p className="alert" role="alert">
          {job.status === 'cancelled' ? 'Génération annulée.' : (job.error ?? 'La génération a échoué.')}
        </p>
      </section>
    );
  }

  if (!storyboard) {
    return (
      <section className="panel">
        <Mascot signal={mascotSignal} />
        <StoryboardWaiting
          logText={lastLog && 'text' in lastLog ? lastLog.text : undefined}
          error={error ?? undefined}
          action={cancelButton}
        />
      </section>
    );
  }

  const ready = storyboard.scenes.filter((s) => s.html).length;
  const progress = (
    <div className="generation-status">
      {!finished && (
        <p className="muted small" role="status">
          Maquettes : {ready} / {storyboard.scenes.length}
        </p>
      )}
      {cancelButton}
    </div>
  );
  const hasStatus = !finished;
  const allReady = ready === storyboard.scenes.length;
  const videoButton = finished && job?.status === 'done' && (
    <>
      <button type="button" className="video-btn" onClick={onVideo} disabled={!frozen && !allReady}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
          <path d="M8 5.5v13l10.5-6.5z" />
        </svg>
        {frozen ? 'Voir la vidéo' : 'Générer la vidéo'}
      </button>
      {frozen && <p className="muted small">Storyboard figé : la vidéo a été lancée.</p>}
    </>
  );
  const viewTabs = (
    <div className="view-bar">
      <div className="view-tabs" role="tablist" aria-label="Vue du storyboard">
        <button
          type="button"
          role="tab"
          id="view-tab-editor"
          aria-selected={!timeline}
          aria-controls="view-panel"
          tabIndex={timeline ? -1 : 0}
          onClick={() => showTimeline(false)}
        >
          Liste des scènes
        </button>
        <button
          type="button"
          role="tab"
          id="view-tab-timeline"
          aria-selected={timeline}
          aria-controls="view-panel"
          tabIndex={timeline ? 0 : -1}
          onClick={() => showTimeline(true)}
        >
          Timeline
        </button>
      </div>
      {videoButton && <div className="view-actions">{videoButton}</div>}
    </div>
  );

  if (timeline) {
    return (
      <div key="timeline" className={`view-${viewMotion}`}>
        {viewTabs}
        <div role="tabpanel" id="view-panel" aria-labelledby="view-tab-timeline">
          <StoryboardTimelineScreen
            jobId={jobId}
            storyboard={storyboard}
            editable={editable}
            linkable={!frozen}
            generating={!finished}
            statusSlot={!finished ? progress : undefined}
            onEditScene={(id) => {
              setChoice(id);
              showTimeline(false);
            }}
            onGenerate={(id) => void generateMockup(id)}
            onChanged={() => setRefreshKey((k) => k + 1)}
          />
        </div>
      </div>
    );
  }

  return (
    <div key="editor" className={`view-${viewMotion}`}>
      {viewTabs}
      <div role="tabpanel" id="view-panel" aria-labelledby="view-tab-editor">
      <Mascot signal={mascotSignal} />
      {!selected && hasStatus && progress}
      {job?.status === 'error' && <p className="alert" role="alert">{job.error ?? 'La génération a échoué.'}</p>}
      {job?.status === 'cancelled' && <p className="alert" role="alert">Génération annulée : les maquettes restantes ne seront pas créées.</p>}
      {actionError && <p className="alert" role="alert">{actionError}</p>}
      {selected && (
        <SceneEditor
          statusSlot={hasStatus ? progress : undefined}
          jobId={jobId}
          scenes={storyboard.scenes}
          sorties={storyboard.sorties ?? []}
          scene={selected}
          theme={storyboard.theme}
          generating={!finished}
          finished={finished}
          editable={!frozen}
          onSelect={switchScene}
          onDirtyChange={setSceneDirty}
          onChanged={() => setRefreshKey((k) => k + 1)}
          onInsert={insert}
          onReorder={reorder}
          onDuplicate={duplicate}
          onDelete={remove}
        />
      )}
      {editable && storyboard && (
        <SortiesEditor
          key={refreshKey}
          jobId={jobId}
          scenes={storyboard.scenes}
          sorties={storyboard.sorties ?? []}
          onChanged={() => setRefreshKey((k) => k + 1)}
        />
      )}
      </div>
    </div>
  );
}
