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
const USD_TO_EUR = 0.89;
const NANO_AIU_PER_AIU = 1_000_000_000;
const API_RATES_USD_PER_MILLION = {
  'gpt-6-luna': [0.1, 0.5],
  'gpt-6-sol': [2, 10],
  'gpt-6.1-sol': [2, 10],
  'gpt-6-astra': [10, 50],
  'gpt-5.6-luna': [0.2, 1.2],
  'gpt-5.6-terra': [2, 12],
  'gpt-5.6-sol': [4, 20],
  'gpt-5.4-mini': [0.75, 4.5],
  'gpt-5.4': [2.5, 15],
  'gpt-5.3-codex': [1.75, 14],
  'gpt-5-mini': [0.25, 2],
  'gpt-5-nano': [0.05, 0.4],
  'gpt-5': [1.25, 10],
  'claude-haiku-4.5': [1, 5],
  'claude-sonnet-4.5': [3, 15],
  'claude-sonnet-4.6': [3, 15],
  'claude-sonnet-5': [2, 10],
  'claude-sonnet-5.5': [2, 10],
  'claude-opus-4.5': [5, 25],
  'claude-opus-4.6': [5, 25],
  'claude-opus-4.7': [5, 25],
  'claude-opus-4.8': [5, 25],
  'claude-opus-5': [5, 25],
  'claude-opus-5.5': [4, 20],
  'gemini-2.5-flash-lite': [0.1, 0.4],
  'gemini-2.5-flash': [0.3, 2.5],
  'gemini-2.5-pro': [1.25, 10],
  'gemini-3.1-flash-lite': [0.25, 1.5],
  'gemini-3.8-flash': [0.75, 3.75],
  'gemini-3.1-pro': [2, 12],
};

export const summarizeUsage = (events) => {
  if (!events.length) return undefined;

  let inputTokens = 0;
  let outputTokens = 0;
  let nanoAiu = 0;
  let aiuCalls = 0;
  let pricedCalls = 0;
  let estimatedUsd = 0;
  let tokensComplete = true;
  const missingModels = new Set();

  for (const event of events) {
    const validInput = Number.isSafeInteger(event.inputTokens) && event.inputTokens >= 0;
    const validOutput = Number.isSafeInteger(event.outputTokens) && event.outputTokens >= 0;
    const aiu = event.copilotUsage?.totalNanoAiu;
    const validAiu = Number.isSafeInteger(aiu) && aiu >= 0;
    const modelName = typeof event.model === 'string' ? event.model.trim() : '';
    const modelKey = modelName.toLowerCase().split('/').at(-1).replace(/\s+/g, '-');
    const rates = Object.hasOwn(API_RATES_USD_PER_MILLION, modelKey) ? API_RATES_USD_PER_MILLION[modelKey] : undefined;

    if (validInput) inputTokens += event.inputTokens;
    else tokensComplete = false;
    if (validOutput) outputTokens += event.outputTokens;
    else tokensComplete = false;
    if (validAiu) {
      nanoAiu += aiu;
      aiuCalls++;
    }

    if (rates && validInput && validOutput) {
      estimatedUsd += (event.inputTokens * rates[0] + event.outputTokens * rates[1]) / 1_000_000;
      pricedCalls++;
    } else missingModels.add(modelName || 'Modèle inconnu');
  }

  return {
    calls: events.length,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    tokensComplete,
    aiu: { value: aiuCalls ? nanoAiu / NANO_AIU_PER_AIU : null, complete: aiuCalls === events.length },
    apiEstimate: {
      eur: pricedCalls ? estimatedUsd * USD_TO_EUR : null,
      complete: pricedCalls === events.length,
      missingModels: [...missingModels],
    },
  };
};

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
    usageEvents: [],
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

export const publicView = ({ id, status, steps, log, error, result, analysis, brief, usage }) => ({
  id,
  status,
  steps,
  log: log.slice(-50),
  error,
  title: brief.title,
  analysis,
  usage,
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
    } else if (ev.type === 'usage' && ev.data && typeof ev.data === 'object') job.usageEvents.push(ev.data);
    else if (ev.type === 'error') failure = ev.message;
  });

  child.on('close', (code) => {
    clearTimeout(timer);
    running--;
    job.usage = summarizeUsage(job.usageEvents);
    delete job.usageEvents;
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
