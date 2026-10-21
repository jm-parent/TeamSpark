import { Fragment, useEffect, useRef, useState, type DragEvent } from 'react';
import { cancelJob, insertScene, reorderScenes, type Scene, type Storyboard, type Theme } from './api.ts';
import { moveSceneId, neighbourSceneId } from './sceneNavigation.ts';
import { SceneDetails } from './SceneDetails.tsx';
import { ScenePreview } from './ScenePreview.tsx';
import { useJob } from './useJob.ts';

// Seules les couleurs hexadécimales sont rendues : une valeur CSS libre venue de l'IA (ex. url(...)) ne doit pas atteindre le style.
const HEX = /^#[0-9a-f]{3,8}$/i;

const PAINTER_GIF = `${import.meta.env?.BASE_URL ?? '/'}mascot-painter.gif`;

// Miroir de STORYBOARD_LIMITS.scenesMax (server/storyboard.mjs).
const SCENES_MAX = 12;

function Arrow({ down = false }: { down?: boolean }) {
  return (
    <svg className={down ? 'arrow arrow-down' : 'arrow'} viewBox="0 0 64 32" aria-hidden="true">
      <path d="M2 11h34V3l26 13-26 13v-8H2z" />
    </svg>
  );
}

// La maquette, avec un bouton par-dessus pour la sélectionner : l'iframe ne reçoit donc aucun clic.
function SceneMedia({
  scene,
  generating,
  small = false,
  badge = true,
  selected,
  label,
  onSelect,
}: {
  scene: Scene;
  generating: boolean;
  small?: boolean;
  badge?: boolean;
  selected?: boolean;
  label?: string;
  onSelect?: () => void;
}) {
  const classes = ['preview', selected && 'selected'].filter(Boolean).join(' ');
  return (
    <div className={classes}>
      {scene.html ? (
        <ScenePreview html={scene.html} title={scene.titre} />
      ) : (
        <div className={generating ? 'preview-placeholder painting' : 'preview-placeholder'}>
          {generating ? (
            <>
              <img className="painter" src={PAINTER_GIF} alt="" />
              <span>Maquette en cours…</span>
            </>
          ) : (
            'Maquette indisponible'
          )}
        </div>
      )}
      {badge && <span className="duration-badge">durée {scene.duree} sec</span>}
      {onSelect && (
        <button type="button" className="preview-hit" aria-label={label} aria-pressed={selected} onClick={onSelect} />
      )}
    </div>
  );
}

function SceneCard({
  scene,
  index,
  generating,
  onSelect,
}: {
  scene: Scene;
  index: number;
  generating: boolean;
  onSelect: () => void;
}) {
  return (
    <article className="scene">
      <SceneMedia
        scene={scene}
        generating={generating}
        label={`Ouvrir la scène ${index + 1} : ${scene.titre}`}
        onSelect={onSelect}
      />
      <div className="caption">
        <h3>
          {index + 1}. {scene.titre}
        </h3>
        <p>{scene.description}</p>
        <p className="muted small">
          <strong>Animation :</strong> {scene.animation}
        </p>
      </div>
    </article>
  );
}

function SceneTimeline({
  scenes,
  generating,
  onSelect,
}: {
  scenes: Scene[];
  generating: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="timeline-view">
      <ol className="timeline">
        {scenes.map((scene, i) => (
          <Fragment key={scene.id}>
            {i > 0 && (
              <li className="timeline-arrow" aria-hidden="true">
                <Arrow down />
              </li>
            )}
            <li>
              <SceneCard scene={scene} index={i} generating={generating} onSelect={() => onSelect(scene.id)} />
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  );
}

function SceneEditor({
  jobId,
  scenes,
  scene,
  theme,
  generating,
  finished,
  onSelect,
  onExit,
  onChanged,
  onInsert,
  onReorder,
}: {
  jobId: string;
  scenes: Scene[];
  scene: Scene;
  theme: Theme;
  generating: boolean;
  finished: boolean;
  onSelect: (id: string) => void;
  onExit: () => void;
  onChanged: () => void;
  onInsert: (index: number) => void;
  onReorder: (ids: string[]) => void;
}) {
  const index = scenes.findIndex((s) => s.id === scene.id);
  const stripRef = useRef<HTMLOListElement>(null);
  // Ajout et glisser-déposer seulement une fois la génération terminée. `dropAt` : position d'insertion visée (0 à n).
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const full = scenes.length >= SCENES_MAX;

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
      <ol className="strip" ref={stripRef}>
        {scenes.map((s, i) => (
          <Fragment key={s.id}>
            {finished && i > 0 && (
              <li className="strip-gap" onDragOver={(e) => dragOver(e, i)} onDrop={drop}>
                {!full && (
                  <button
                    type="button"
                    className="strip-add"
                    aria-label={`Insérer une scène avant la scène ${i + 1}`}
                    title="Insérer une scène"
                    onClick={() => onInsert(i)}
                  >
                    +
                  </button>
                )}
              </li>
            )}
            <li
              className={[dragId === s.id && 'dragging', dropAt === i && 'drop-before'].filter(Boolean).join(' ') || undefined}
              draggable={finished}
              onDragStart={(e) => startDrag(e, s.id)}
              onDragEnd={endDrag}
              onDragOver={(e) => cardDragOver(e, i)}
              onDrop={drop}
            >
              <SceneMedia
                scene={s}
                generating={generating}
                badge={false}
                selected={s.id === scene.id}
                label={`Scène ${i + 1} : ${s.titre}`}
                onSelect={() => onSelect(s.id)}
              />
            </li>
          </Fragment>
        ))}
        {finished && (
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

      <div className="editor-bar">
        <span className="editor-title">
          <span className="dot" aria-hidden="true" />
          Scène {index + 1} · {scene.titre}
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
        <button type="button" className="secondary" title="Revenir à la timeline (Échap)" onClick={onExit}>
          Vue compacte
        </button>
      </div>

      <div className="editor-body">
        <SceneMedia scene={scene} generating={generating} />
        <SceneDetails
          key={scene.id}
          jobId={jobId}
          scene={scene}
          theme={theme}
          finished={finished}
          onChanged={onChanged}
        />
      </div>
    </section>
  );
}

function ThemeBar({ storyboard }: { storyboard: Storyboard }) {
  const { theme, scenes } = storyboard;
  const total = scenes.reduce((sum, s) => sum + s.duree, 0);
  return (
    <div className="theme-bar">
      <span className="swatches" aria-hidden="true">
        {theme.couleurs.filter((c) => HEX.test(c)).map((c) => (
          <i key={c} style={{ background: c }} />
        ))}
      </span>
      <span>
        <strong>Thème : {theme.nom}</strong> <span className="muted">— {theme.ambiance}</span>
      </span>
      <span className="spacer" />
      <span className="muted">
        {scenes.length} scènes · {total} s
      </span>
    </div>
  );
}

export function StoryboardScreen({ jobId, onBack }: { jobId: string; onBack: () => void }) {
  // Incrémenté après chaque modification : relance la lecture du job (une régénération le repasse en cours).
  const [refreshKey, setRefreshKey] = useState(0);
  const { job, error, reload } = useJob(jobId, refreshKey);
  const [actionError, setActionError] = useState<string | null>(null);
  const storyboard = job?.storyboard;
  const finished = !!job && job.status !== 'queued' && job.status !== 'running';
  const lastLog = [...(job?.events ?? [])].reverse().find((e) => e.type === 'log' || e.type === 'warning');

  // undefined : pas encore choisi, la première scène s'ouvre dès que le storyboard existe. null : timeline.
  const [choice, setChoice] = useState<string | null | undefined>(undefined);
  const selectedId = choice === undefined ? (storyboard?.scenes[0]?.id ?? null) : choice;

  // Échap revient à la timeline, les flèches passent d'une scène à l'autre.
  useEffect(() => {
    if (!storyboard || selectedId === null) return;
    const ids = storyboard.scenes.map((s) => s.id);
    const onKey = (e: KeyboardEvent) => {
      // Les champs de saisie et la popup de confirmation gèrent leurs propres touches.
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [role="dialog"]')) return;
      if (e.key === 'Escape') setChoice(null);
      else if (e.key === 'ArrowLeft') setChoice(neighbourSceneId(ids, selectedId, -1));
      else if (e.key === 'ArrowRight') setChoice(neighbourSceneId(ids, selectedId, 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [storyboard, selectedId]);

  // Quitter pendant la génération l'annule : sinon elle continuerait en tâche de fond. Sans effet si le job est terminé.
  const leave = async () => {
    if (!finished) await cancelJob(jobId).catch(() => {});
    onBack();
  };

  // La nouvelle scène est ouverte dès que le storyboard relu la contient.
  const insert = async (index: number) => {
    setActionError(null);
    try {
      const { scene } = await insertScene(jobId, index);
      await reload();
      setChoice(scene.id);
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

  const back = (
    <div className="app-toolbar">
      <button type="button" className="secondary" onClick={leave}>
        ← Modifier le script
      </button>
      {!finished && (
        <button type="button" className="secondary" onClick={leave}>
          Annuler la génération
        </button>
      )}
    </div>
  );

  if (finished && job.status !== 'done' && !storyboard) {
    return (
      <>
        {back}
        <section className="panel">
          <p className="alert" role="alert">
            {job.status === 'cancelled' ? 'Génération annulée.' : (job.error ?? 'La génération a échoué.')}
          </p>
        </section>
      </>
    );
  }

  if (!storyboard) {
    return (
      <>
        {back}
        <section className="panel">
          <p>Rédaction du storyboard…</p>
          {lastLog && 'text' in lastLog && <p className="muted small">{lastLog.text}</p>}
          {error && <p className="alert" role="alert">{error}</p>}
        </section>
      </>
    );
  }

  const ready = storyboard.scenes.filter((s) => s.html).length;
  const selected = storyboard.scenes.find((s) => s.id === selectedId);
  return (
    <>
      {back}
      <ThemeBar storyboard={storyboard} />
      {!finished && (
        <p className="muted small" role="status">
          Maquettes : {ready} / {storyboard.scenes.length}
        </p>
      )}
      {job?.status === 'error' && <p className="alert" role="alert">{job.error ?? 'La génération a échoué.'}</p>}
      {job?.status === 'cancelled' && <p className="alert" role="alert">Génération annulée : les maquettes restantes ne seront pas créées.</p>}
      {actionError && <p className="alert" role="alert">{actionError}</p>}
      {selected ? (
        <SceneEditor
          jobId={jobId}
          scenes={storyboard.scenes}
          scene={selected}
          theme={storyboard.theme}
          generating={!finished}
          finished={finished}
          onSelect={setChoice}
          onExit={() => setChoice(null)}
          onChanged={() => setRefreshKey((k) => k + 1)}
          onInsert={insert}
          onReorder={reorder}
        />
      ) : (
        <SceneTimeline scenes={storyboard.scenes} generating={!finished} onSelect={setChoice} />
      )}
    </>
  );
}
