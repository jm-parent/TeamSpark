// Jobs Wake en mémoire (comme sparkgen) : un seul job actif à la fois.
import { randomUUID } from 'node:crypto';
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createProgressTracker } from './progress.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const jobs = new Map();

export const isJobId = (id) => UUID.test(String(id ?? ''));

export function createJob({ jobsDir, style }) {
  const id = randomUUID();
  const dir = join(jobsDir, id);
  mkdirSync(join(dir, 'out'), { recursive: true });
  const job = {
    id,
    dir,
    style,
    status: 'queued',
    error: null,
    createdAt: Date.now(),
    tracker: createProgressTracker(),
  };
  jobs.set(id, job);
  return job;
}

export const getJob = (id) => (isJobId(id) ? jobs.get(id) ?? null : null);

export const activeJob = () => [...jobs.values()].find((j) => j.status === 'queued' || j.status === 'running') ?? null;

export const videoPath = (job) => join(job.dir, 'out', 'animated.mp4');

export function hasVideo(job) {
  try {
    return statSync(videoPath(job)).size > 0;
  } catch {
    return false;
  }
}

export function setJobStatus(id, status, error = null) {
  const job = jobs.get(id);
  if (!job) return;
  job.status = status;
  job.error = error;
}

export function publicJob(job) {
  const finished = job.status === 'done';
  return {
    id: job.id,
    status: job.status,
    error: job.error,
    style: job.style ? { slug: job.style.slug, name: job.style.name } : null,
    steps: job.tracker.snapshot(finished),
    hasVideo: finished && hasVideo(job),
  };
}
