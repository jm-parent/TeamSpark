import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { buildResult } from './package.mjs';
import { readAnalysis } from './analysis.mjs';

const WORKER = fileURLToPath(new URL('./worker.mjs', import.meta.url));
const JOBS_ROOT = process.env.STUDIO_JOBS_DIR ?? join(tmpdir(), 'teamspark-studio');
const MAX_RUNNING = Number(process.env.STUDIO_MAX_JOBS ?? 1);
const TTL_MS = 2 * 3600_000;
const JOB_TIMEOUT_MS = 40 * 60_000;
const ANALYZE_TIMEOUT_MS = 10 * 60_000;
const SECRETS = ['SESSION_SECRET', 'GITHUB_CLIENT_SECRET', 'GITHUB_CLIENT_ID'];
const ACCESS_DENIED = 'Accès GitHub Copilot refusé : jeton expiré ou compte sans abonnement Copilot. Reconnectez-vous.';

const jobs = new Map();
const queue = [];
let running = 0;

export const jobDir = (id) => join(JOBS_ROOT, id);
export const newJobDir = (id) => (mkdirSync(jobDir(id), { recursive: true }), jobDir(id));

const stepsFor = (logoMode) => [
  ...(logoMode === 'ai' ? [{ id: 'logo', label: 'Logo' }] : []),
  { id: 'analyse', label: 'Analyse et fiche project.md' },
  { id: 'video-compose', label: 'Composition de la vidéo' },
  { id: 'video-render', label: 'Rendu de la vidéo' },
  { id: 'package', label: 'Contrôle et archive' },
];

const publish = (job, ev) => {
  for (const fn of job.listeners) fn(ev);
};

const setStep = (job, id) => {
  const i = job.steps.findIndex((s) => s.id === id);
  if (i < 0 || i < job.stepIdx) return; // l'agent peut relancer un rendu : on ne recule jamais
  job.stepIdx = i;
  job.steps.forEach((s, k) => (s.state = k < i ? 'done' : k === i ? 'running' : 'todo'));
  publish(job, { type: 'steps', steps: job.steps });
};

export function createJob({ id, owner, token, brief, kind = 'video' }) {
  const job = {
    id,
    owner,
    token,
    brief,
    kind,
    status: 'queued',
    steps: (kind === 'analyze' ? [{ id: 'analyse', label: 'Analyse du code' }] : stepsFor(brief.logoMode)).map((s) => ({ ...s, state: 'todo' })),
    log: [],
    stepIdx: -1,
    listeners: new Set(),
    createdAt: Date.now(),
  };
  jobs.set(id, job);
  queue.push(job);
  pump();
  return job;
}

// Un job n'est visible que par son propriétaire.
export const getJob = (id, owner) => {
  const job = jobs.get(id);
  return job && job.owner === owner ? job : undefined;
};

export const hasActiveJob = (owner) =>
  [...jobs.values()].some((j) => j.owner === owner && (j.status === 'queued' || j.status === 'running'));

export const publicView = ({ id, status, steps, log, error, result, analysis, brief }) => ({
  id,
  status,
  steps,
  log: log.slice(-50),
  error,
  title: brief.title,
  analysis,
  result: result && {
    slug: result.slug,
    projectMd: result.projectMd,
    files: result.files,
    extras: result.extras,
    shareCopy: result.shareCopy,
    omitted: result.omitted,
    warnings: result.warnings,
    videoSeconds: result.videoSeconds,
  },
});

function pump() {
  while (running < MAX_RUNNING && queue.length) run(queue.shift());
}

function run(job) {
  running++;
  job.status = 'running';
  setStep(job, job.steps[0].id);
  publish(job, { type: 'status', status: 'running' });

  const env = { ...process.env, STUDIO_JOB_DIR: jobDir(job.id), STUDIO_MODE: job.kind };
  for (const k of SECRETS) delete env[k];
  const child = spawn(process.execPath, [WORKER], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  child.stdin.end(job.token + '\n'); // le token ne transite ni par l'environnement ni par la ligne de commande
  delete job.token;

  let failure;
  const timer = setTimeout(() => {
    failure = 'Délai dépassé.';
    child.kill();
  }, job.kind === 'analyze' ? ANALYZE_TIMEOUT_MS : JOB_TIMEOUT_MS);

  createInterface({ input: child.stdout }).on('line', (line) => {
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      return;
    }
    if (ev.type === 'step') setStep(job, ev.id);
    else if (ev.type === 'log') {
      job.log.push(ev.text);
      publish(job, { type: 'log', text: ev.text });
    } else if (ev.type === 'error') failure = ev.message;
  });

  child.on('close', (code) => {
    clearTimeout(timer);
    running--;
    try {
      if (code !== 0 && !failure) failure = `Le processus de génération s'est arrêté (code ${code}).`;
      if (failure) throw new Error(/401|Bad credentials|No GitHub OAuth token/i.test(failure) ? ACCESS_DENIED : failure);
      if (job.kind === 'analyze') job.analysis = readAnalysis(jobDir(job.id));
      else {
        setStep(job, 'package');
        job.result = buildResult(jobDir(job.id), job.brief.duration);
      }
      job.steps.forEach((s) => (s.state = 'done'));
      job.status = 'done';
    } catch (e) {
      job.status = 'error';
      job.error = e.message;
    }
    publish(job, { type: 'end', job: publicView(job) });
    pump();
  });
}

setInterval(() => {
  for (const [id, job] of jobs) {
    if (job.status !== 'queued' && job.status !== 'running' && Date.now() - job.createdAt > TTL_MS) {
      rmSync(jobDir(id), { recursive: true, force: true });
      jobs.delete(id);
    }
  }
}, 10 * 60_000).unref();
