import { useEffect, useState } from 'react';
import { createJob, fetchJob, fetchStyles, sourceUrl, type Job, type StyleCatalogue } from '../api';
import { DEFAULT_MODEL, type ModelId } from '../models';
import { UploadStep } from './UploadStep';
import { SANS_STYLE, SANS_STYLE_NAME, StyleStep } from './StyleStep';
import { ConsigneStep } from './ConsigneStep';
import { ProgressStep } from './ProgressStep';
import { ResultStep } from './ResultStep';
import { VideoView } from './VideoView';
import { VIDEO_JOB_KEY } from '../useVideoJob';
import { AppShell } from './AppShell';
import { ChoixPanel, type Choix, type EtapeChoix } from './ChoixPanel';
import { StatsView } from './StatsView';
import { HistoryView } from './HistoryView';

type Phase = 'upload' | 'style' | 'consigne' | 'progress' | 'result';
type Vue = 'parcours' | 'stats' | 'historique' | 'video';

const ETAPE_DE_PHASE: Record<Phase, number> = { upload: 0, style: 1, consigne: 2, progress: 3, result: 4 };

const JOB_KEY = 'wake.jobId';
const POLL_MS = 2000;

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
  // Les pages Statistiques et Historique remplacent le parcours sans le réinitialiser : la génération en cours continue.
  const [vue, setVue] = useState<Vue>('parcours');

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
    setPhase('upload');
  }

  // Revenir sur une étape depuis le panneau repart du choix validé, pas d'un brouillon abandonné.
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

  const pages = { onStats: () => setVue('stats'), onHistory: () => setVue('historique'), onVideo: () => setVue('video') };

  if (vue === 'stats') {
    return (
      <AppShell etape={null} page="Statistiques" {...pages}>
        <StatsView onBack={() => setVue('parcours')} />
      </AppShell>
    );
  }

  if (vue === 'historique') {
    return (
      <AppShell etape={null} page="Historique" {...pages}>
        <HistoryView
          onBack={() => setVue('parcours')}
          onOpen={async (id) => {
            const ouvert = await fetchJob(id);
            if (ouvert.kind === 'video') {
              localStorage.setItem(VIDEO_JOB_KEY, id);
              setVue('video');
              return;
            }
            reprendre(ouvert);
            setVue('parcours');
          }}
        />
      </AppShell>
    );
  }

  if (vue === 'video') {
    return (
      <AppShell etape={null} page="Vidéo" {...pages}>
        <VideoView />
      </AppShell>
    );
  }

  return (
    <AppShell etape={ETAPE_DE_PHASE[phase]} {...pages}>
      <div className="workspace">
        <div className="workspace-main">
          <header>
            <h1>Photo animée</h1>
            <p className="subtitle">Transformez une image en photo animée dans le style de votre choix.</p>
          </header>

          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}

          {phase === 'upload' && (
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
          )}

          {phase === 'style' && (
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
          )}

          {phase === 'consigne' && (
            <ConsigneStep
              prompt={prompt}
              model={model}
              onPrompt={setPrompt}
              onModel={setModel}
              styleSlug={styleSlug && styleSlug !== SANS_STYLE ? styleSlug : null}
              onBack={() => setPhase('style')}
              onValider={() => setChoix((c) => ({ ...c, prompt, model }))}
            />
          )}

          {phase === 'progress' && job && <ProgressStep job={job} onRetry={restart} />}

          {phase === 'result' && job && (
            <ResultStep jobId={job.id} styleName={job.style?.name ?? null} onRestart={restart} />
          )}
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

