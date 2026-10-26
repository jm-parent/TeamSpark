import { useEffect, useState } from 'react';
import { errorMessage, getJob, getVideo, startVideo, videoFileUrl, type Job, type VideoStatus } from '../api.ts';

const POLL_MS = 1500;

const aiu = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const count = (n: number) => Math.round(n).toLocaleString('fr-FR');
const seconds = (s: number) => `${s} s`;

function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m} min ${s} s` : `${s} s`;
}

// Récapitulatif, rendu puis résultat : la phase vient de l'état serveur (video.json), relu pendant le rendu.
export function VideoScreen({ jobId, onBack }: { jobId: string; onBack: () => void }) {
  const [job, setJob] = useState<Job | null>(null);
  const [status, setStatus] = useState<VideoStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getJob(jobId).then(setJob).catch((e) => setError(errorMessage(e)));
    getVideo(jobId).then(setStatus).catch((e) => setError(errorMessage(e)));
  }, [jobId]);

  const rendering = status?.video?.status === 'rendering';
  useEffect(() => {
    if (!rendering) return;
    const id = setInterval(() => {
      getVideo(jobId).then(setStatus).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(id);
  }, [jobId, rendering]);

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

  if (!job?.storyboard || !status) {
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
          {storyboard.scenes.length} scène(s) · {seconds(totalSeconds)} · thème « {storyboard.theme.nom} ». Le storyboard sera figé au lancement.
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
      <div className="actions">
        <button type="button" onClick={launch} disabled={busy}>
          {video?.status === 'error' ? 'Relancer la génération de la vidéo' : 'Lancer la génération de la vidéo'}
        </button>
        <button type="button" className="secondary" onClick={onBack}>
          Retour au storyboard
        </button>
      </div>
    </section>
  );
}
