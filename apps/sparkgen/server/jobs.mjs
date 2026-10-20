import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const ACTIVE = ['queued', 'running'];
const END_STATUSES = ['done', 'error'];
const FILE = 'storyboard.json';
const ID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const jobs = new Map();

const requireJob = (jobId) => {
  if (typeof jobId !== 'string' || !ID_FORMAT.test(jobId)) throw new Error('Identifiant de job invalide.');
  const job = jobs.get(jobId);
  if (!job) throw new Error('Job introuvable.');
  return job;
};

// Un job est actif de sa création jusqu'à endJob (appelé par le runner à la fin du worker).
export function createJob({ account, dir }) {
  if (typeof account !== 'string' || account === '') throw new Error('Compte requis.');
  if (typeof dir !== 'string' || dir === '') throw new Error('Dossier de job requis.');
  if ([...jobs.values()].some((j) => j.account === account && ACTIVE.includes(j.status)))
    throw new Error("Un job est déjà en cours pour ce compte : attendez sa fin avant d'en lancer un autre.");

  const id = randomUUID();
  const jobDir = join(resolve(dir), id);
  mkdirSync(jobDir, { recursive: true });
  const job = { id, account, status: 'queued', dir: jobDir };
  jobs.set(id, job);
  return { id, status: job.status, dir: jobDir };
}

export function endJob(jobId, status) {
  if (!END_STATUSES.includes(status)) throw new Error(`Fin de job inconnue : ${status}.`);
  requireJob(jobId).status = status;
}

// Lecture seule de l'état d'un job (utilisée par les routes HTTP).
export function getJob(jobId) {
  const job = requireJob(jobId);
  return { id: job.id, account: job.account, status: job.status, dir: job.dir };
}

// Le worker réécrit le fichier de façon atomique : on ne lit jamais un JSON à moitié écrit.
export function readStoryboard(jobId) {
  const path = join(requireJob(jobId).dir, FILE);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}
