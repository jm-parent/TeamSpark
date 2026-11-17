import { useEffect, useState } from 'react';
import { createVideoJob, fetchJob, type Job, type VideoApproach } from './api';
import { DEFAULT_MODEL, type ModelId } from './models';

// Clé du job vidéo courant : l'historique la pose avant d'ouvrir la page Vidéo.
export const VIDEO_JOB_KEY = 'wake.videoJobId';
export const VIDEO_MAX_BYTES = 500 * 1024 * 1024;
const POLL_MS = 2000;

// Parcours « Maxxer cette vidéo », commun aux deux interfaces : envoi, suivi et reprise après rechargement.
export function useVideoJob() {
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = localStorage.getItem(VIDEO_JOB_KEY);
    if (!id) return;
    fetchJob(id)
      .then(setJob)
      .catch(() => localStorage.removeItem(VIDEO_JOB_KEY));
  }, []);

  const jobId = job?.id;
  const status = job?.status;
  useEffect(() => {
    if (!jobId || status === 'done' || status === 'error') return;
    const timer = window.setTimeout(() => {
      fetchJob(jobId).then(setJob).catch((e: Error) => setError(e.message));
    }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [jobId, status, job]);

  async function lancer(video: File, approach: VideoApproach, prompt: string, model: ModelId = DEFAULT_MODEL) {
    setBusy(true);
    setError(null);
    try {
      const cree = await createVideoJob(video, approach, prompt, model);
      localStorage.setItem(VIDEO_JOB_KEY, cree.id);
      setJob(cree);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function recommencer() {
    localStorage.removeItem(VIDEO_JOB_KEY);
    setJob(null);
    setError(null);
  }

  const phase: 'idle' | 'progress' | 'result' = !job ? 'idle' : job.status === 'done' ? 'result' : 'progress';
  return { job, phase, error, setError, busy, lancer, recommencer };
}
