import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { validateStoryboard } from './storyboard.mjs';

const KINDS = ['storyboard', 'render'];
const ACTIVE = ['queued', 'running'];
const END_STATUSES = ['done', 'error'];
const OPTION_KEYS = ['ton', 'langue', 'logo', 'imageUsage'];
const FILE = 'storyboard.json';
const ID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const jobs = new Map();

const requireJob = (jobId) => {
  if (typeof jobId !== 'string' || !ID_FORMAT.test(jobId)) throw new Error('Identifiant de job invalide.');
  const job = jobs.get(jobId);
  if (!job) throw new Error('Job introuvable.');
  return job;
};

const writeAtomic = (path, text) => {
  // Fichier temporaire puis rename : un lecteur ne voit jamais un JSON à moitié écrit.
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, text);
    renameSync(tmp, path);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
};

// Un job est actif de sa création jusqu'à endJob (appelé par le runner à la fin du worker).
export function createJob({ account, kind, dir }) {
  if (typeof account !== 'string' || account === '') throw new Error('Compte requis.');
  if (!KINDS.includes(kind)) throw new Error(`Type de job inconnu : ${kind}.`);
  if (typeof dir !== 'string' || dir === '') throw new Error('Dossier de job requis.');
  if ([...jobs.values()].some((j) => j.account === account && ACTIVE.includes(j.status)))
    throw new Error("Un job est déjà en cours pour ce compte : attendez sa fin avant d'en lancer un autre.");

  const id = randomUUID();
  const jobDir = join(resolve(dir), id);
  mkdirSync(jobDir, { recursive: true });
  const job = { id, account, kind, status: 'queued', dir: jobDir };
  jobs.set(id, job);
  return { id, kind, status: job.status, dir: jobDir };
}

export function endJob(jobId, status) {
  if (!END_STATUSES.includes(status)) throw new Error(`Fin de job inconnue : ${status}.`);
  requireJob(jobId).status = status;
}

// Lecture seule de l'état d'un job (utilisée par les routes HTTP).
export function getJob(jobId) {
  const job = requireJob(jobId);
  return { id: job.id, account: job.account, kind: job.kind, status: job.status, dir: job.dir };
}

export function readStoryboard(jobId) {
  const path = join(requireJob(jobId).dir, FILE);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

export function writeDraft(jobId, storyboard) {
  const job = requireJob(jobId);
  if (job.kind !== 'storyboard') throw new Error('Seul un job storyboard a un brouillon.');
  if (readStoryboard(jobId)?.status === 'validated') throw new Error('Storyboard validé : modification refusée.');
  if (storyboard?.status !== 'draft') throw new Error('Le brouillon doit avoir le statut « draft ».');

  const result = validateStoryboard(storyboard);
  if (!result.ok) throw new Error(result.errors.join(' '));
  writeAtomic(join(job.dir, FILE), JSON.stringify(result.value, null, 2));
  return result.value;
}

export function validateJob(jobId, options = {}) {
  const job = requireJob(jobId);
  if (job.kind !== 'storyboard') throw new Error('Seul un job storyboard peut être validé.');
  const current = readStoryboard(jobId);
  if (!current) throw new Error('Aucun storyboard à valider.');
  if (current.status === 'validated') throw new Error('Storyboard déjà validé.');
  if (options === null || typeof options !== 'object' || Array.isArray(options))
    throw new Error('options doit être un objet.');

  const picked = Object.fromEntries(OPTION_KEYS.filter((k) => Object.hasOwn(options, k)).map((k) => [k, options[k]]));
  const result = validateStoryboard({ ...current, status: 'validated', options: { ...current.options, ...picked } });
  if (!result.ok) throw new Error(result.errors.join(' '));
  writeAtomic(join(job.dir, FILE), JSON.stringify(result.value, null, 2));
  return result.value;
}
