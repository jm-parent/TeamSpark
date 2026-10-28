import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

const ACTIVE = ['queued', 'running'];
const END_STATUSES = ['done', 'error'];
const FILE = 'storyboard.json';
const REQUEST = 'request.json';
const ID_FORMAT = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Job de démonstration partagé : lecture seule pour tous les comptes, préparé hors ligne par `npm run demo:seed`.
export const DEMO_ACCOUNT = '__demo__';
export const DEMO_JOB_ID = 'de3a0000-0000-4000-8000-000000000001';

const jobs = new Map();

// Enregistre le job de démo s'il est déjà préparé sur disque. Sans effet sinon, et sans rien écrire.
export function registerDemoJob(dir) {
  const jobDir = join(resolve(dir), DEMO_JOB_ID);
  if (!existsSync(join(jobDir, FILE))) return false;
  jobs.set(DEMO_JOB_ID, { id: DEMO_JOB_ID, account: DEMO_ACCOUNT, status: 'done', dir: jobDir });
  return true;
}

export function isDemoJob(job) {
  return job.account === DEMO_ACCOUNT;
}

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

// Remet un job terminé en file (régénération d'une maquette) : même dossier, même compte.
export function reopenJob(jobId) {
  const job = requireJob(jobId);
  if ([...jobs.values()].some((j) => j.account === job.account && ACTIVE.includes(j.status)))
    throw new Error("Un job est déjà en cours pour ce compte : attendez sa fin avant d'en lancer un autre.");
  job.status = 'queued';
  return { id: job.id, status: job.status, dir: job.dir };
}

export function endJob(jobId, status) {
  if (!END_STATUSES.includes(status)) throw new Error(`Fin de job inconnue : ${status}.`);
  const job = requireJob(jobId);
  // Un job annulé le reste : la fin du worker tué ne doit pas le repasser en « done » ou « error ».
  if (job.status !== 'cancelled') job.status = status;
}

// Annule un job actif (sans effet sinon) et libère tout de suite le compte. Le processus du worker est tué par l'appelant.
export function cancelJob(jobId) {
  const job = requireJob(jobId);
  if (!ACTIVE.includes(job.status)) return false;
  job.status = 'cancelled';
  return true;
}

export function activeJobId(account) {
  return [...jobs.values()].find((j) => j.account === account && ACTIVE.includes(j.status))?.id;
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

export function readRequest(jobId) {
  const path = join(requireJob(jobId).dir, REQUEST);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

export function isActiveJob(jobId) {
  const job = jobs.get(jobId);
  return job !== undefined && ACTIVE.includes(job.status);
}

// Remet en mémoire un job archivé (après redémarrage ou ouverture depuis l'historique) : ses fichiers sont réécrits dans un dossier de job.
// Sans effet si le job est déjà en mémoire.
export function restoreJob({ id, account, status, dir, script, storyboard }) {
  if (jobs.has(id)) return getJob(id);
  if (!ID_FORMAT.test(id)) throw new Error('Identifiant de job invalide.');
  const jobDir = join(resolve(dir), id);
  mkdirSync(jobDir, { recursive: true });
  writeFileSync(join(jobDir, REQUEST), JSON.stringify({ script }));
  if (storyboard && !existsSync(join(jobDir, FILE))) writeFileSync(join(jobDir, FILE), JSON.stringify(storyboard));
  jobs.set(id, { id, account, status, dir: jobDir });
  return getJob(id);
}
