import { useCallback, useEffect, useState } from 'react';
import { getJob, type Job } from './api.ts';

// Polling simple : on s'arrête dès que le job est terminé (done, error ou cancelled).
// refreshKey relance le polling sur un job déjà terminé (régénération d'une scène).
const POLL_INTERVAL_MS = 1500;

export function useJob(jobId: string | null, refreshKey = 0) {
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setJob(null);
    setError(null);
  }, [jobId]);

  useEffect(() => {
    setError(null);
    if (!jobId) return;

    let cancelled = false;
    let timer: number | undefined;

    const tick = async () => {
      try {
        const next = await getJob(jobId);
        if (cancelled) return;
        setJob(next);
        setError(null);
        if (next.status !== 'queued' && next.status !== 'running') return;
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Lecture du job impossible.');
      }
      timer = window.setTimeout(tick, POLL_INTERVAL_MS);
    };

    void tick();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [jobId, refreshKey]);

  // Relit le job tout de suite (après une insertion ou un réordonnancement), sans relancer le polling.
  const reload = useCallback(async () => {
    if (!jobId) return;
    setJob(await getJob(jobId));
  }, [jobId]);

  return { job, error, reload };
}
