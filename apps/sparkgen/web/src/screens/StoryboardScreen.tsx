import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { errorMessage, regenerateMockups, regenerateScene, updateTheme, validateTheme, type Scene, type Theme } from '../api.ts';
import { cheminJob } from '../paths.ts';
import { ScenePreview } from '../components/ScenePreview.tsx';
import { StoryboardTimelineScreen } from './StoryboardTimelineScreen.tsx';
import { StoryboardProgress, StoryboardSkeletonTimeline } from './StoryboardSkeletonTimeline.tsx';
import { ThemeDesignScreen, designChanges, type DesignChoice } from './ThemeDesignScreen.tsx';
import { useJob } from '../useJob.ts';
import { Button } from '@sparks/ui/Button';
import { useNotify } from '../notify.tsx';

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
// Durée du relais squelette → storyboard : la timeline réelle commence à 120 ms, ses nœuds finissent vers 500 ms (voir styles.css).
const HANDOFF_MS = 520;

export function StoryboardScreen({ jobId, step }: { jobId: string; step: 'design' | 'timeline' }) {
  const navigate = useNavigate();
  // Incrémenté après chaque modification : relance la lecture du job (une régénération le repasse en cours).
  const [refreshKey, setRefreshKey] = useState(0);
  const { job, error } = useJob(jobId, refreshKey);
  const notify = useNotify();
  // Choix de design fait pendant la rédaction du storyboard : appliqué dès qu'il existe.
  const [pendingDesign, setPendingDesign] = useState<DesignChoice | null>(null);
  const applyingDesign = useRef(false);
  const storyboard = job?.storyboard;
  const finished = !!job && job.status !== 'queued' && job.status !== 'running';
  // Une fois la vidéo lancée, le storyboard est figé : l'édition est désactivée.
  const frozen = !!job?.frozen;
  const editable = finished && !frozen;
  const lastLog = [...(job?.events ?? [])].reverse().find((e) => e.type === 'log' || e.type === 'warning');

  // Pendant la génération, l'annulation reste sur place ; la sortie passe par le fil d'ariane.
  const cancelButton = !finished ? (
    <Button appearance="secondary" onClick={() => navigate('/')}>
      Annuler la génération
    </Button>
  ) : null;
  // Génère (ou régénère) la maquette d'une scène ; le suivi du job reprend via refreshKey.
  const generateMockup = async (sceneId: string) => {
    try {
      await regenerateScene(jobId, sceneId);
      setRefreshKey((k) => k + 1);
    } catch (e) {
      notify('error', e instanceof Error ? e.message : 'Génération de la maquette impossible.');
    }
  };
  // Lance les premières maquettes depuis la timeline, une fois le design validé.
  const startMockups = async () => {
    try {
      await regenerateMockups(jobId);
      setRefreshKey((k) => k + 1);
    } catch (e) {
      notify('error', e instanceof Error ? e.message : 'Lancement des maquettes impossible.');
    }
  };
  // Le choix est mémorisé, puis appliqué par l'effet ci-dessous quand le storyboard est disponible. La timeline s'ouvre tout de suite.
  const chooseDesign = async (choice: DesignChoice) => {
    setPendingDesign(choice);
    navigate(cheminJob(jobId, 'timeline'));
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
        if (pendingDesign.kind !== 'ai') await updateTheme(jobId, designChanges(storyboard.theme, pendingDesign));
        await validateTheme(jobId);
        setRefreshKey((k) => k + 1);
      } catch (e) {
        notify('error', errorMessage(e));
        setPendingDesign(null);
      } finally {
        applyingDesign.current = false;
      }
    })();
  }, [pendingDesign, storyboard, jobId, notify]);

  // L'URL suit l'écran réel une fois le job terminé (validation du design, storyboard figé) : un F5 ou un lien retombe au bon endroit.
  const ecranReel = storyboard && finished ? (!frozen && !pendingDesign && storyboard.themeValidated === false ? 'design' : 'timeline') : null;
  useEffect(() => {
    if (ecranReel && ecranReel !== step) navigate(cheminJob(jobId, ecranReel), { replace: true });
  }, [ecranReel, step, jobId, navigate]);

  // Relais squelette → storyboard : le squelette s'efface pendant que la vraie timeline apparaît. Les dépendances sont des booléens, car le job est relu à chaque poll.
  const hasStoryboard = !!storyboard;
  const skeletonShown = !hasStoryboard && !!pendingDesign;
  const [handoff, setHandoff] = useState(false);
  const skeletonWasShown = useRef(false);
  useEffect(() => {
    if (skeletonShown) {
      skeletonWasShown.current = true;
      return;
    }
    if (!hasStoryboard || !skeletonWasShown.current) return;
    skeletonWasShown.current = false;
    setHandoff(true);
    const id = window.setTimeout(() => setHandoff(false), HANDOFF_MS);
    return () => window.clearTimeout(id);
  }, [skeletonShown, hasStoryboard]);

  if (finished && job.status !== 'done' && !storyboard) {
    return (
      <div key="failed" className="sb-view">
        <section className="panel">
          <p className="alert" role="alert">
            {job.status === 'cancelled' ? 'Génération annulée.' : (job.error ?? 'La génération a échoué.')}
          </p>
        </section>
      </div>
    );
  }

  // Écran Design dès la validation du script : le storyboard se rédige en arrière-plan.
  const designOpen = !frozen && !pendingDesign && (storyboard ? storyboard.themeValidated === false : !finished);
  if (designOpen) {
    return (
      <div key="design" className="sb-view">
        <ThemeDesignScreen
          jobId={jobId}
          theme={storyboard?.theme ?? EMPTY_THEME}
          onChoose={chooseDesign}
        />
      </div>
    );
  }

  if (!storyboard) {
    return (
      <div key="skeleton" className="sb-view">
        <StoryboardSkeletonTimeline
          statusSlot={
            <StoryboardProgress
              logText={lastLog && 'text' in lastLog ? lastLog.text : undefined}
              error={error ?? undefined}
              action={cancelButton}
            />
          }
        />
      </div>
    );
  }

  // Le design s'applique en arrière-plan : la timeline reste visible, sans édition ni premières maquettes le temps de l'application.
  const applying = !!pendingDesign;
  const ready = storyboard.scenes.filter((s) => s.html).length;
  const progress = (
    <div className="generation-status">
      {applying && <p className="muted small" role="status">Application du design…</p>}
      {!finished && (
        <p className="muted small" role="status">
          Maquettes : {ready} / {storyboard.scenes.length}
        </p>
      )}
      {cancelButton}
    </div>
  );
  const mockupsPending = finished && !frozen && ready === 0 && !applying;
  const viewBar = frozen ? (
    <div className="view-bar">
      <div className="view-actions"><p className="muted small">Storyboard figé : la vidéo a été lancée.</p></div>
    </div>
  ) : null;

  return (
    <div key="timeline" className={handoff ? 'sb-view sb-view-handoff' : 'sb-view'}>
      {handoff && (
        <div className="sb-skeleton-ghost" aria-hidden="true">
          <StoryboardSkeletonTimeline statusSlot={null} />
        </div>
      )}
      {viewBar}
      {job?.status === 'error' && <p className="alert" role="alert">{job.error ?? 'La génération a échoué.'}</p>}
      {job?.status === 'cancelled' && <p className="alert" role="alert">Génération annulée : les maquettes restantes ne seront pas créées.</p>}
      <StoryboardTimelineScreen
        jobId={jobId}
        storyboard={storyboard}
        editable={editable && !applying}
        linkable={!frozen}
        generating={!finished}
        statusSlot={!finished || applying ? progress : undefined}
        mockups={mockupsPending ? { onStart: () => void startMockups() } : undefined}
        video={finished && job?.status === 'done' ? { frozen, onVideo: () => navigate(cheminJob(jobId, 'video')) } : undefined}
        renderPreview={(scene) => <SceneMedia scene={scene} generating={!finished} />}
        onGenerate={(id) => void generateMockup(id)}
        onChanged={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
