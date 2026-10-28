import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { errorMessage, regenerateMockups, regenerateScene, updateTheme, validateTheme, type Scene, type Theme } from '../api.ts';
import { ScenePreview } from '../components/ScenePreview.tsx';
import { Mascot } from '../mascot/Mascot.tsx';
import type { MascotSignal } from '../mascot/mood.ts';
import { StoryboardWaiting } from './StoryboardWaiting.tsx';
import { StoryboardTimelineScreen } from './StoryboardTimelineScreen.tsx';
import { ThemeDesignScreen, designChanges, type DesignChoice } from './ThemeDesignScreen.tsx';
import { useJob } from '../useJob.ts';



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
function SceneMedia({ scene, generating }: { scene: Scene; generating: boolean }) {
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

const EMPTY_THEME: Theme = { nom: '', couleurs: [], ambiance: '' };

export function StoryboardScreen({ jobId, onLeave, onVideo }: { jobId: string; onLeave: () => void; onVideo: () => void }) {
  // Incrémenté après chaque modification : relance la lecture du job (une régénération le repasse en cours).
  const [refreshKey, setRefreshKey] = useState(0);
  const { job, error } = useJob(jobId, refreshKey);
  const [actionError, setActionError] = useState<string | null>(null);
  // Choix de design fait pendant la rédaction du storyboard : appliqué dès qu'il existe.
  const [pendingDesign, setPendingDesign] = useState<DesignChoice | null>(null);
  const applyingDesign = useRef(false);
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

  // Pendant la génération, l'annulation reste sur place ; la sortie passe par le fil d'ariane.
  const cancelButton = !finished ? (
    <button type="button" className="secondary" onClick={onLeave}>
      Annuler la génération
    </button>
  ) : null;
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
  // Lance les premières maquettes depuis la timeline, une fois le design validé.
  const startMockups = async () => {
    setActionError(null);
    try {
      await regenerateMockups(jobId);
      setRefreshKey((k) => k + 1);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Lancement des maquettes impossible.');
    }
  };
  // Le choix est mémorisé ici, puis appliqué par l'effet ci-dessous quand le storyboard est disponible.
  const chooseDesign = async (choice: DesignChoice) => {
    setActionError(null);
    setPendingDesign(choice);
  };
  useEffect(() => {
    if (!pendingDesign || !storyboard) return;
    if (storyboard.themeValidated !== false) {
      setPendingDesign(null);
      return;
    }
    if (applyingDesign.current) return;
    applyingDesign.current = true;
    void (async () => {
      try {
        await updateTheme(jobId, designChanges(storyboard.theme, pendingDesign));
        await validateTheme(jobId);
        setRefreshKey((k) => k + 1);
      } catch (e) {
        setActionError(errorMessage(e));
        setPendingDesign(null);
      } finally {
        applyingDesign.current = false;
      }
    })();
  }, [pendingDesign, storyboard, jobId]);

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

  // Écran Design dès la validation du script : le storyboard se rédige en arrière-plan.
  const designOpen = !frozen && !pendingDesign && (storyboard ? storyboard.themeValidated === false : !finished);
  if (designOpen) {
    return (
      <ThemeDesignScreen
        jobId={jobId}
        theme={storyboard?.theme ?? EMPTY_THEME}
        generating={!finished}
        notice={actionError}
        onChoose={chooseDesign}
      />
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

  if (pendingDesign) {
    return (
      <section className="panel">
        <p className="muted" role="status">Application du design…</p>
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
  const mockupsButton = finished && !frozen && ready === 0 && (
    <button type="button" onClick={() => void startMockups()}>
      Générer les maquettes
    </button>
  );
  const viewBar = (
    <div className="view-bar">
      {mockupsButton && <div className="view-actions">{mockupsButton}</div>}
      {videoButton && <div className="view-actions">{videoButton}</div>}
    </div>
  );

  return (
    <div>
      {viewBar}
      {job?.status === 'error' && <p className="alert" role="alert">{job.error ?? 'La génération a échoué.'}</p>}
      {job?.status === 'cancelled' && <p className="alert" role="alert">Génération annulée : les maquettes restantes ne seront pas créées.</p>}
      {actionError && <p className="alert" role="alert">{actionError}</p>}
      <StoryboardTimelineScreen
        jobId={jobId}
        storyboard={storyboard}
        editable={editable}
        linkable={!frozen}
        generating={!finished}
        statusSlot={!finished ? progress : undefined}
        renderPreview={(scene) => <SceneMedia scene={scene} generating={!finished} />}
        onGenerate={(id) => void generateMockup(id)}
        onChanged={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
