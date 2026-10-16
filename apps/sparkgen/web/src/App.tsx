import { useState } from 'react';
import BorderBeam from '@sparks/ui/BorderBeam';
import ShimmerButton from '@sparks/ui/ShimmerButton';
import ThemePicker from '@sparks/ui/ThemePicker';
import { startRender, errorMessage, videoUrl, type Job, type JobEvent } from './api.ts';
import { InputForm } from './InputForm.tsx';
import { Editor } from './Editor.tsx';
import { useJob } from './useJob.ts';

function describeEvent(event: JobEvent): string | null {
  switch (event.type) {
    case 'step':
      return `Étape : ${event.id ?? '…'}`;
    case 'log':
      return event.text ?? null;
    case 'warning':
      return `Attention : ${event.text ?? ''}`;
    case 'error':
      return `Erreur : ${event.message ?? ''}`;
    case 'done':
      return 'Terminé.';
  }
}

function JobEvents({ job }: { job: Job }) {
  const lines = job.events.map(describeEvent).filter((l): l is string => l !== null);
  if (lines.length === 0) return null;
  return (
    <ul className="events">
      {lines.slice(-10).map((line, i) => (
        <li key={i}>{line}</li>
      ))}
    </ul>
  );
}

const STATUS_LABEL: Record<Job['status'], string> = {
  queued: 'En attente…',
  running: 'En cours…',
  done: 'Terminé',
  error: 'Échec',
};

function RenderPanel({ jobId }: { jobId: string }) {
  const [renderId, setRenderId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { job: render, error: pollError } = useJob(renderId);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const { id } = await startRender(jobId);
      setRenderId(id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setStarting(false);
    }
  };

  return (
    <section className="panel">
      <h2>Rendu</h2>
      {!renderId && (
        <button type="button" onClick={start} disabled={starting}>
          {starting ? 'Lancement…' : 'Lancer le rendu'}
        </button>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {renderId && (
        <>
          <p>
            Statut du rendu : <strong>{render ? STATUS_LABEL[render.status] : 'Lecture…'}</strong>
          </p>
          {render && <JobEvents job={render} />}
          {render?.status === 'error' && <p className="alert" role="alert">{render.error ?? 'Le rendu a échoué.'}</p>}
          {render?.status === 'done' && (
            <p>
              <ShimmerButton href={videoUrl(renderId)} download="video.mp4">
                Télécharger la vidéo
              </ShimmerButton>
            </p>
          )}
          {pollError && <p className="alert" role="alert">{pollError}</p>}
        </>
      )}
      {render?.status === 'done' && <BorderBeam size={120} duration={10} />}
    </section>
  );
}

function Workspace({ jobId, onReset }: { jobId: string; onReset: () => void }) {
  const { job, error } = useJob(jobId);
  const [validated, setValidated] = useState(false);

  if (!job) {
    return (
      <section className="panel">
        <p>Génération du storyboard en cours…</p>
        {error && <p className="alert" role="alert">{error}</p>}
      </section>
    );
  }

  if (job.status === 'error') {
    return (
      <section className="panel">
        <p className="alert" role="alert">{job.error ?? 'La génération a échoué.'}</p>
        <button type="button" onClick={onReset}>Recommencer</button>
      </section>
    );
  }

  if (job.status !== 'done') {
    return (
      <section className="panel">
        <p>Génération du storyboard : <strong>{STATUS_LABEL[job.status]}</strong></p>
        <JobEvents job={job} />
      </section>
    );
  }

  if (!job.storyboard) {
    return (
      <section className="panel">
        <p className="alert" role="alert">Storyboard indisponible.</p>
        <button type="button" onClick={onReset}>Recommencer</button>
      </section>
    );
  }

  return (
    <>
      <Editor jobId={jobId} initial={job.storyboard} onValidated={() => setValidated(true)} />
      {validated && <RenderPanel jobId={jobId} />}
    </>
  );
}

export function App() {
  const [jobId, setJobId] = useState<string | null>(null);

  return (
    <main className="app">
      <header className="app-header">
        <div>
          <a className="back" href="/">← Sparks</a>
          <h1>Gen</h1>
        </div>
        <div className="app-header-tools">
          {jobId && (
            <button type="button" className="secondary" onClick={() => setJobId(null)}>
              Nouvelle présentation
            </button>
          )}
          <ThemePicker />
        </div>
      </header>
      {jobId ? (
        <Workspace key={jobId} jobId={jobId} onReset={() => setJobId(null)} />
      ) : (
        <InputForm onCreated={setJobId} />
      )}
    </main>
  );
}
