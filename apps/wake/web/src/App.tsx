import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react';
import { createJob, fetchJob, fetchStyles, sourceUrl, type Job, type StyleCatalogue } from './api';
import { DEFAULT_MODEL, type ModelId } from './models';
import { UploadStep } from './UploadStep';
import { SANS_STYLE, SANS_STYLE_NAME, StyleStep } from './StyleStep';
import { ConsigneStep } from './ConsigneStep';
import { ProgressStep } from './ProgressStep';
import { ResultStep } from './ResultStep';
import { VideoView } from './VideoView';
import { VIDEO_JOB_KEY } from './useVideoJob';
import { AppShell, type Vue } from './AppShell';
import type { Ambiance } from './Backdrop';
import { ChoixPanel, type Choix, type EtapeChoix } from './ChoixPanel';
import Stepper, { Step } from './bits/Stepper';
import SplitText from './bits/SplitText';

const StatsView = lazy(() => import('./StatsView').then((m) => ({ default: m.StatsView })));
const HistoryView = lazy(() => import('./HistoryView').then((m) => ({ default: m.HistoryView })));

type Phase = 'upload' | 'style' | 'consigne' | 'progress' | 'result';

const ETAPE_DE_PHASE: Record<Phase, number> = { upload: 1, style: 2, consigne: 3, progress: 4, result: 5 };
const PHASE_EDITABLE: Record<number, EtapeChoix> = { 1: 'upload', 2: 'style', 3: 'consigne' };

const JOB_KEY = 'wake.jobId';
const POLL_MS = 2000;

// Le Stepper reprend la palette de la cabine : plaque sombre, curseur ambré.
const STEPPER_THEME = {
  '--stepper-frame': 'rgb(22 18 15 / 0.82)',
  '--stepper-frame-edge': 'rgb(239 231 218 / 0.1)',
  '--stepper-frame-highlight': 'rgb(239 231 218 / 0.06)',
  '--stepper-frame-shadow': '0 30px 60px -30px rgb(0 0 0 / 0.9), 0 2px 6px -2px rgb(0 0 0 / 0.6)',
  '--stepper-tile': 'linear-gradient(180deg, #2f261f 0%, #231c17 100%)',
  '--stepper-well': 'rgb(239 231 218 / 0.05)',
  '--stepper-ink': '#efe7da',
  '--stepper-muted': 'rgb(239 231 218 / 0.6)',
  '--stepper-faint': 'rgb(239 231 218 / 0.24)',
} as CSSProperties;

export function App() {
  const [phase, setPhase] = useState<Phase>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [catalogue, setCatalogue] = useState<StyleCatalogue | null>(null);
  const [styleSlug, setStyleSlug] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState<ModelId>(DEFAULT_MODEL);
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [choix, setChoix] = useState<Choix>({});
  // Historique et Statistiques remplacent le parcours sans le réinitialiser : la génération en cours continue.
  const [vue, setVue] = useState<Vue>('parcours');
  // Change à chaque nouveau parcours : le Stepper oublie les étapes déjà atteintes.
  const [run, setRun] = useState(0);

  // Remet le parcours sur une génération existante : suivi si elle tourne ou a échoué, résultat si elle est finie.
  function reprendre(restored: Job) {
    localStorage.setItem(JOB_KEY, restored.id);
    setJob(restored);
    setError(null);
    setStyleSlug(restored.style?.slug ?? SANS_STYLE);
    setChoix({
      imageSrc: sourceUrl(restored.id),
      style: restored.style ?? { slug: null, name: SANS_STYLE_NAME },
      prompt: restored.prompt,
      model: restored.model ?? undefined,
    });
    setPhase(restored.status === 'done' ? 'result' : 'progress');
  }

  // Reprend la dernière génération après un rechargement de la page.
  useEffect(() => {
    const id = localStorage.getItem(JOB_KEY);
    if (!id) return;
    fetchJob(id)
      .then(reprendre)
      .catch(() => localStorage.removeItem(JOB_KEY));
  }, []);

  useEffect(() => {
    if (phase !== 'style' || catalogue) return;
    fetchStyles().then(setCatalogue).catch((e: Error) => setError(e.message));
  }, [phase, catalogue]);

  useEffect(() => {
    if (job?.status === 'done') setPhase('result');
  }, [job]);

  const styleChoice =
    styleSlug === null
      ? null
      : styleSlug === SANS_STYLE
        ? { slug: null, name: SANS_STYLE_NAME }
        : {
            slug: styleSlug,
            name: catalogue?.styles.find((s) => s.slug === styleSlug)?.name ?? job?.style?.name ?? styleSlug,
            icone: catalogue?.styles.find((s) => s.slug === styleSlug)?.icone,
          };

  const jobId = job?.id;
  const jobStatus = job?.status;
  useEffect(() => {
    if (phase !== 'progress' || !jobId || jobStatus === 'done' || jobStatus === 'error') return;
    const timer = window.setTimeout(() => {
      fetchJob(jobId).then(setJob).catch((e: Error) => setError(e.message));
    }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [phase, jobId, jobStatus, job]);

  async function generate() {
    const { image, style, prompt: consigne, model: modele } = choix;
    if (!image || !style || consigne === undefined || !modele) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createJob(image, style.slug, consigne, modele);
      localStorage.setItem(JOB_KEY, created.id);
      setJob(created);
      setPhase('progress');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    localStorage.removeItem(JOB_KEY);
    setJob(null);
    setFile(null);
    setStyleSlug(null);
    setPrompt('');
    setModel(DEFAULT_MODEL);
    setChoix({});
    setError(null);
    setRun((r) => r + 1);
    setPhase('upload');
  }

  // Revenir sur une étape repart du choix validé, pas d'un brouillon abandonné.
  function editer(etape: EtapeChoix) {
    setError(null);
    if (etape === 'upload') setFile(choix.image ?? null);
    if (etape === 'style') setStyleSlug(choix.style ? (choix.style.slug ?? SANS_STYLE) : null);
    if (etape === 'consigne') {
      setPrompt(choix.prompt ?? '');
      setModel(choix.model ?? DEFAULT_MODEL);
    }
    setPhase(etape);
  }

  const avantGeneration = phase === 'upload' || phase === 'style' || phase === 'consigne';

  const ambiance: Ambiance =
    vue !== 'parcours' || job?.status === 'error'
      ? 'quiet'
      : phase === 'progress'
        ? 'running'
        : phase === 'result'
          ? 'done'
          : 'idle';

  const ouvrirVue = (cible: Vue) => {
    setVue(cible);
    window.scrollTo({ top: 0 });
  };

  if (vue === 'stats') {
    return (
      <AppShell vue={vue} onVue={ouvrirVue} ambiance={ambiance}>
        <Suspense fallback={<div className="skeleton" style={{ height: 320 }} />}>
          <StatsView />
        </Suspense>
      </AppShell>
    );
  }

  if (vue === 'video') {
    return (
      <AppShell vue={vue} onVue={ouvrirVue} ambiance={ambiance}>
        <VideoView />
      </AppShell>
    );
  }

  if (vue === 'historique') {
    return (
      <AppShell vue={vue} onVue={ouvrirVue} ambiance={ambiance}>
        <Suspense fallback={<div className="skeleton" style={{ height: 320 }} />}>
          <HistoryView
            onOpen={async (id) => {
              const ouvert = await fetchJob(id);
              if (ouvert.kind === 'video') {
                localStorage.setItem(VIDEO_JOB_KEY, id);
                ouvrirVue('video');
                return;
              }
              reprendre(ouvert);
              setRun((r) => r + 1);
              ouvrirVue('parcours');
            }}
          />
        </Suspense>
      </AppShell>
    );
  }

  return (
    <AppShell vue={vue} onVue={ouvrirVue} ambiance={ambiance}>
      <div className="page-head">
        <SplitText
          tag="h1"
          text="Réveillez une photo."
          splitType="chars"
          delay={28}
          duration={0.9}
          effect="flip"
          trigger="load"
          textAlign="left"
        />
        <p>Une image fixe, un style, une consigne : Wake la transforme en photo animée.</p>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <div className="workspace">
        <div className="stage">
          <span key={phase} className="cue" aria-hidden="true" />
          <Stepper
            key={run}
            step={ETAPE_DE_PHASE[phase]}
            onStepChange={(n) => {
              const cible = PHASE_EDITABLE[n];
              if (avantGeneration && cible) editer(cible);
            }}
            linear
            disableStepIndicators={!avantGeneration}
            showFooter={false}
            width="100%"
            radius={26}
            theme="dark"
            accentColor="#ffb547"
            style={STEPPER_THEME}
          >
            <Step title="Image">
              <UploadStep
                file={file}
                onFile={(picked) => {
                  setFile(picked);
                  setError(null);
                }}
                onValider={() => {
                  if (file) setChoix((c) => ({ ...c, image: file }));
                  setPhase('style');
                }}
              />
            </Step>
            <Step title="Style">
              <StyleStep
                catalogue={catalogue}
                selected={styleSlug}
                onSelect={setStyleSlug}
                onBack={() => setPhase('upload')}
                onValider={() => {
                  if (styleChoice) setChoix((c) => ({ ...c, style: styleChoice }));
                  setPhase('consigne');
                }}
              />
            </Step>
            <Step title="Consigne">
              <ConsigneStep
                prompt={prompt}
                model={model}
                onPrompt={setPrompt}
                onModel={setModel}
                styleSlug={styleSlug && styleSlug !== SANS_STYLE ? styleSlug : null}
                onBack={() => setPhase('style')}
                onValider={() => setChoix((c) => ({ ...c, prompt, model }))}
              />
            </Step>
            <Step title="Génération">{job && <ProgressStep job={job} onRetry={restart} />}</Step>
            <Step title="Résultat">
              {job && <ResultStep jobId={job.id} styleName={job.style?.name ?? null} onRestart={restart} />}
            </Step>
          </Stepper>
        </div>

        <ChoixPanel
          choix={choix}
          onEdit={avantGeneration ? editer : undefined}
          generation={avantGeneration ? { busy, onGenerate: generate } : undefined}
        />
      </div>
    </AppShell>
  );
}
