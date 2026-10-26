import { useEffect, useState } from 'react';
import {
  bragFileUrl,
  errorMessage,
  getBrag,
  getJob,
  getVideo,
  startBrag,
  startVideo,
  videoFileUrl,
  type BragEvent,
  type BragState,
  type BragStatus,
  type Job,
  type VideoStatus,
} from '../api.ts';

const POLL_MS = 1500;

const aiu = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const count = (n: number) => Math.round(n).toLocaleString('fr-FR');
const seconds = (s: number) => `${s} s`;

// Étapes du skill Brag, dans l'ordre (libellés côté serveur : brag.mjs, BRAG_PHASE_LABELS).
const BRAG_PHASES = ['Inspection', 'Plan', 'Composition', 'Livraison'];

// Progression et journal de Brag, repliés comme dans Studio. Ouvert seulement en cas d'erreur.
function BragDetails({ brag, events }: { brag: BragState | null; events: BragEvent[] }) {
  const phase = events.reduce((n, e) => (e.type === 'phase' ? Math.max(n, e.id) : n), 0);
  const lines = events.flatMap((e) => (e.type === 'phase' ? [] : [e.type === 'error' ? `Erreur : ${e.message ?? ''}` : (e.text ?? '')]));
  const label =
    brag?.status === 'error'
      ? 'Erreur'
      : brag?.status === 'done'
        ? 'Terminé'
        : phase > 0
          ? `Étape ${phase}/${BRAG_PHASES.length} : ${BRAG_PHASES[phase - 1]}`
          : 'Démarrage…';
  return (
    <details className="brag-details" open={brag?.status === 'error'}>
      <summary>
        <span>Détails Brag</span> <span className="muted small">{label}</span>
      </summary>
      <ol className="brag-steps">
        {BRAG_PHASES.map((name, i) => {
          const id = i + 1;
          const state = brag?.status === 'done' || id < phase ? 'done' : id === phase ? 'current' : 'todo';
          return (
            <li key={name} className={state}>
              {state === 'done' ? '✓ ' : ''}
              {name}
            </li>
          );
        })}
      </ol>
      <pre className="brag-log" aria-label="Journal de Brag">
        {lines.length > 0 ? lines.join('\n') : 'Aucune ligne pour l’instant.'}
      </pre>
    </details>
  );
}

function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m} min ${s} s` : `${s} s`;
}

// Récapitulatif, rendu puis résultat : la phase vient de l'état serveur (video.json et brag.json), relu pendant le rendu.
export function VideoScreen({ jobId, onBack }: { jobId: string; onBack: () => void }) {
  const [job, setJob] = useState<Job | null>(null);
  const [status, setStatus] = useState<VideoStatus | null>(null);
  const [bragStatus, setBragStatus] = useState<BragStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getJob(jobId).then(setJob).catch((e) => setError(errorMessage(e)));
    getVideo(jobId).then(setStatus).catch((e) => setError(errorMessage(e)));
    getBrag(jobId).then(setBragStatus).catch((e) => setError(errorMessage(e)));
  }, [jobId]);

  const rendering = status?.video?.status === 'rendering';
  const bragRendering = bragStatus?.brag?.status === 'rendering';
  useEffect(() => {
    if (!rendering && !bragRendering) return;
    const id = setInterval(() => {
      if (rendering) getVideo(jobId).then(setStatus).catch(() => {});
      if (bragRendering) getBrag(jobId).then(setBragStatus).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(id);
  }, [jobId, rendering, bragRendering]);

  const launch = async () => {
    setBusy(true);
    setError(null);
    try {
      await startVideo(jobId);
      setStatus(await getVideo(jobId));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const launchBrag = async () => {
    setBusy(true);
    setError(null);
    try {
      await startBrag(jobId);
      setBragStatus(await getBrag(jobId));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (!job?.storyboard || !status || !bragStatus) {
    return (
      <section className="panel">
        {error ? <p className="alert" role="alert">{error}</p> : <p>Chargement…</p>}
        <button type="button" className="secondary" onClick={onBack}>
          Retour au storyboard
        </button>
      </section>
    );
  }

  const { storyboard } = job;
  const totalSeconds = storyboard.scenes.reduce((n, s) => n + s.duree, 0);
  const video = status.video;
  const brag = bragStatus.brag;
  const bragDone = brag?.status === 'done';
  const bragBusy = brag?.status === 'rendering';
  const videoDone = video?.status === 'done';

  // Résultat Brag (seul, ou en complément de la vidéo directe si elle est prête).
  const bragSection = bragDone && (
    <>
      <h3>Vidéo Brag</h3>
      <dl className="video-stats">
        <dt>Temps de génération</dt>
        <dd>{brag.durationMs !== undefined ? formatDuration(brag.durationMs) : '–'}</dd>
        <dt>Coût Brag</dt>
        <dd>{aiu(bragStatus.usage.aiu)} AIU</dd>
        <dt>Appels au modèle</dt>
        <dd>{count(bragStatus.usage.calls)}</dd>
      </dl>
      <p className="muted small">Vidéo composée par Brag à partir des scènes, sans voix ni musique.</p>
      <div className="actions">
        <a className="button" href={bragFileUrl(jobId)} download>
          Télécharger la vidéo Brag
        </a>
      </div>
    </>
  );

  if (bragBusy && !rendering) {
    return (
      <section className="panel">
        <h2>Génération avec Brag</h2>
        <p className="muted small" role="status">
          Brag compose la vidéo à partir des scènes. Cela peut prendre plusieurs minutes. Vous pouvez quitter cet écran : il continue.
        </p>
        <BragDetails brag={brag} events={bragStatus.events} />
      </section>
    );
  }

  if (bragDone && !videoDone && !rendering) {
    return (
      <section className="panel">
        <h2>Vidéo Brag prête</h2>
        {bragSection}
        <div className="actions">
          <button type="button" className="secondary" onClick={onBack}>
            Retour au storyboard
          </button>
        </div>
      </section>
    );
  }

  if (video?.status === 'done') {
    return (
      <section className="panel">
        <h2>Vidéo prête</h2>
        <dl className="video-stats">
          <dt>Durée de la vidéo</dt>
          <dd>{seconds(totalSeconds)}</dd>
          <dt>Temps de rendu</dt>
          <dd>{video.durationMs !== undefined ? formatDuration(video.durationMs) : '–'}</dd>
          <dt>Coût de la génération</dt>
          <dd>{aiu(status.usage.aiu)} AIU</dd>
          <dt>Appels au modèle</dt>
          <dd>{count(status.usage.calls)}</dd>
          <dt>Tokens (entrée / sortie)</dt>
          <dd>
            {count(status.usage.inputTokens)} / {count(status.usage.outputTokens)}
          </dd>
        </dl>
        <p className="muted small">Le rendu de la vidéo n'utilise pas d'IA : le coût correspond au storyboard et aux maquettes.</p>
        {bragSection}
        <div className="actions">
          <a className="button" href={videoFileUrl(jobId)} download>

            Télécharger la vidéo
          </a>
          <button type="button" className="secondary" onClick={onBack}>
            Retour au storyboard
          </button>
        </div>
      </section>
    );
  }

  if (video?.status === 'rendering') {
    const frames = video.frames ?? 0;
    const frame = Math.min(video.frame ?? 0, frames);
    return (
      <section className="panel">
        <h2>Génération de la vidéo</h2>
        <progress max={frames || 1} value={frame} aria-label="Avancement du rendu" />
        <p className="muted small" role="status">
          Image {count(frame)} / {count(frames)}
        </p>
        <p className="muted small">Le rendu peut prendre plusieurs minutes. Vous pouvez quitter cet écran : il continue.</p>
      </section>
    );
  }

  return (
    <section className="panel">
      <h2>{video?.status === 'error' ? 'Échec du rendu' : 'Récapitulatif'}</h2>
      {video?.status === 'error' && (
        <p className="alert" role="alert">
          {video.error ?? 'Le rendu a échoué.'}
        </p>
      )}
      {!video && (
        <p className="muted small">
          {storyboard.scenes.length} scène(s) · {seconds(totalSeconds)}. Le storyboard sera figé au lancement.
        </p>
      )}
      <ol className="video-recap">
        {storyboard.scenes.map((s) => (
          <li key={s.id}>
            <strong>{s.titre}</strong> <span className="muted small">{seconds(s.duree)}</span>
            <p className="small">{s.description}</p>
          </li>
        ))}
      </ol>
      {error && <p className="alert" role="alert">{error}</p>}
      {brag?.status === 'error' && (
        <p className="alert" role="alert">
          Brag : {brag.error ?? 'la génération a échoué.'}
        </p>
      )}
      {brag && <BragDetails brag={brag} events={bragStatus.events} />}
      <div className="actions">
        <button type="button" onClick={launch} disabled={busy || bragBusy}>
          {video?.status === 'error' ? 'Relancer la génération de la vidéo' : 'Lancer la génération de la vidéo'}
        </button>
        <button type="button" className="secondary" onClick={launchBrag} disabled={busy}>
          {brag?.status === 'error' ? 'Relancer avec Brag' : 'Générer avec Brag'}
        </button>
        <button type="button" className="secondary" onClick={onBack}>
          Retour au storyboard
        </button>
      </div>
    </section>
  );
}
