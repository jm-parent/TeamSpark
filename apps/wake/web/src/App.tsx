import { useEffect, useState } from 'react';
import { createJob, fetchJob, fetchStyles, type Job, type StyleCatalogue } from './api';
import { DEFAULT_MODEL, type ModelId } from './models';
import { UploadStep } from './UploadStep';
import { StyleStep } from './StyleStep';
import { ConsigneStep } from './ConsigneStep';
import { ProgressStep } from './ProgressStep';
import { ResultStep } from './ResultStep';
import { AppShell } from './AppShell';

type Phase = 'upload' | 'style' | 'consigne' | 'progress' | 'result';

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

  // Reprend une génération en cours après un rechargement de la page.
  useEffect(() => {
    const id = localStorage.getItem(JOB_KEY);
    if (!id) return;
    fetchJob(id)
      .then((restored) => {
        setJob(restored);
        setStyleSlug(restored.style.slug);
        setPhase(restored.status === 'done' ? 'result' : 'progress');
      })
      .catch(() => localStorage.removeItem(JOB_KEY));
  }, []);

  useEffect(() => {
    if (phase !== 'style' || catalogue) return;
    fetchStyles().then(setCatalogue).catch((e: Error) => setError(e.message));
  }, [phase, catalogue]);

  useEffect(() => {
    if (job?.status === 'done') setPhase('result');
  }, [job]);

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
    if (!file || !styleSlug) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createJob(file, styleSlug, prompt, model);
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
    setError(null);
    setPhase('upload');
  }

  return (
    <AppShell etape={ETAPE_DE_PHASE[phase]}>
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
          onNext={() => setPhase('style')}
        />
      )}

      {phase === 'style' && (
        <StyleStep
          catalogue={catalogue}
          selected={styleSlug}
          onSelect={setStyleSlug}
          onBack={() => setPhase('upload')}
          onNext={() => setPhase('consigne')}
        />
      )}

      {phase === 'consigne' && (
        <ConsigneStep
          styleName={catalogue?.styles.find((s) => s.slug === styleSlug)?.name ?? styleSlug ?? ''}
          prompt={prompt}
          busy={busy}
          onPrompt={setPrompt}
          model={model}
          onModel={setModel}
          onBack={() => setPhase('style')}
          onGenerate={generate}
        />
      )}

      {phase === 'progress' && job && <ProgressStep job={job} onRetry={restart} />}

      {phase === 'result' && job && (
        <ResultStep jobId={job.id} styleName={job.style.name} onRestart={restart} />
      )}
    </AppShell>
  );
}
