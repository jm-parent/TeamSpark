// Jobs Wake : en mémoire pour le suivi, et meta.json sur disque pour l'historique (rechargé au démarrage).
// Un seul job actif à la fois.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createProgressTracker, createVideoProgressTracker, STEPS, VIDEO_STEPS } from './progress.mjs';
import { STATS_FILE } from './stats.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const META_FILE = 'meta.json';
export const RETENTION_MS = 7 * 86_400_000;
export const TITLE_MAX = 80;
const jobs = new Map();

export const isJobId = (id) => UUID.test(String(id ?? ''));
export const isLive = (job) => job.status === 'queued' || job.status === 'running';

const defaultTitle = (style, prompt) =>
  (String(prompt ?? '').split('\n').map((l) => l.trim()).find(Boolean) || style?.name || 'Sans style').slice(0, 60);

const steps = (job) => job.tracker?.snapshot(job.status === 'done') ?? job.steps;

function saveMeta(job) {
  const { id, owner, title, style, prompt, model, kind, approach, status, error, createdAt, endedAt } = job;
  const target = join(job.dir, META_FILE);
  writeFileSync(`${target}.tmp`, JSON.stringify({ id, owner, title, style, prompt, model, kind, approach, status, error, createdAt, endedAt, steps: steps(job) }));
  renameSync(`${target}.tmp`, target);
}

// kind : 'image' (photo animée) ou 'video' (vidéo source maxxée). Une vidéo n'a pas de style ni de WebP.
export function createJob({ jobsDir, style, owner = null, prompt = '', model = null, kind = 'image', approach = null, title = null }) {
  const id = randomUUID();
  const dir = join(jobsDir, id);
  mkdirSync(join(dir, 'out'), { recursive: true });
  const job = {
    id,
    dir,
    owner,
    kind,
    approach,
    title: title ?? defaultTitle(style, prompt),
    style: style ? { slug: style.slug, name: style.name } : null,
    prompt,
    model,
    status: 'queued',
    error: null,
    createdAt: Date.now(),
    endedAt: null,
    tracker: kind === 'video' ? createVideoProgressTracker() : createProgressTracker(),
  };
  jobs.set(id, job);
  saveMeta(job);
  return job;
}

// Recharge les jobs connus du disque. Un job resté en cours a perdu son worker : il passe en échec.
export function loadJobs(jobsDir) {
  let names = [];
  try {
    names = readdirSync(jobsDir).filter(isJobId);
  } catch {
    return;
  }
  for (const id of names) {
    if (jobs.has(id)) continue;
    let meta;
    try {
      meta = JSON.parse(readFileSync(join(jobsDir, id, META_FILE), 'utf8'));
    } catch {
      continue;
    }
    const job = { ...meta, id, dir: join(jobsDir, id), tracker: null };
    job.kind ??= 'image';
    job.steps ??= (job.kind === 'video' ? VIDEO_STEPS : STEPS).map((label) => ({ label, state: 'pending', startedAt: null, endedAt: null, log: [] }));
    jobs.set(id, job);
    if (isLive(job)) {
      job.status = 'error';
      job.error = 'Génération interrompue par un redémarrage du serveur.';
      job.endedAt = Date.now();
      saveMeta(job);
    }
  }
}

export const getJob = (id) => (isJobId(id) ? jobs.get(id) ?? null : null);

export const activeJob = () => [...jobs.values()].find(isLive) ?? null;

export const videoPath = (job) => join(job.dir, 'out', 'animated.mp4');
// Rendu brut d'un job vidéo (sans son) ; videoPath reçoit la version finale avec le son d'origine.
export const renderPath = (job) => join(job.dir, 'out', 'picture.mp4');
export const webpPath = (job) => join(job.dir, 'out', 'animated.webp');
export const packagePath = (job) => join(job.dir, 'out', 'package.zip');

const fileExists = (path) => {
  try {
    return statSync(path).size > 0;
  } catch {
    return false;
  }
};

export const hasVideo = (job) => fileExists(videoPath(job));
export const hasWebp = (job) => fileExists(webpPath(job));

export function setJobStatus(id, status, error = null) {
  const job = jobs.get(id);
  if (!job) return;
  job.status = status;
  job.error = error;
  if (!isLive(job)) job.endedAt ??= Date.now();
  saveMeta(job);
}

export function renameJob(job, title) {
  job.title = title;
  saveMeta(job);
}

// Supprime les fichiers du job mais garde stats.json : les statistiques admin restent justes.
export function removeJob(job) {
  jobs.delete(job.id);
  let names = [];
  try {
    names = readdirSync(job.dir);
  } catch {
    return;
  }
  for (const name of names) {
    if (name !== STATS_FILE) rmSync(join(job.dir, name), { recursive: true, force: true });
  }
}

const expired = (job, now) => !isLive(job) && now - (job.endedAt ?? job.createdAt) > RETENTION_MS;

// Historique d'un compte, les plus récents d'abord ; les jobs expirés (tous comptes) sont supprimés au passage.
export function listJobs(owner, now = Date.now()) {
  for (const job of [...jobs.values()]) if (expired(job, now)) removeJob(job);
  return [...jobs.values()]
    .filter((job) => owner && job.owner === owner)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((job) => ({
      id: job.id,
      title: job.title,
      kind: job.kind,
      status: job.status,
      style: job.style,
      createdAt: job.createdAt,
      endedAt: job.endedAt,
      expiresAt: isLive(job) ? null : (job.endedAt ?? job.createdAt) + RETENTION_MS,
      hasVideo: job.status === 'done' && hasVideo(job),
    }));
}

export function publicJob(job) {
  const finished = job.status === 'done';
  return {
    id: job.id,
    title: job.title,
    kind: job.kind,
    approach: job.approach,
    status: job.status,
    error: job.error,
    style: job.style,
    prompt: job.prompt ?? '',
    model: job.model,
    steps: steps(job),
    hasVideo: finished && hasVideo(job),
    hasWebp: finished && hasWebp(job),
    package: job.package ?? null,
  };
}
