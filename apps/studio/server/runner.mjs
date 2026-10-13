import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { buildResult } from './package.mjs';
import { readAnalysis } from './analysis.mjs';
import { isFoundryToken } from './foundry.mjs';
import { USD_TO_EUR, ratesFor } from './pricing.mjs';

const WORKER = fileURLToPath(new URL('./worker.mjs', import.meta.url));
const JOBS_ROOT = process.env.STUDIO_JOBS_DIR ?? join(tmpdir(), 'teamspark-studio');
const MAX_RUNNING = Number(process.env.STUDIO_MAX_JOBS ?? 1);
const TTL_MS = 2 * 3600_000;
const JOB_TIMEOUT_MS = 40 * 60_000;
const ANALYZE_TIMEOUT_MS = 10 * 60_000;
const SECRETS = ['SESSION_SECRET', 'GITHUB_CLIENT_SECRET', 'GITHUB_CLIENT_ID'];
const ACCESS_DENIED = 'Accès GitHub Copilot refusé : jeton expiré ou compte sans abonnement Copilot. Reconnectez-vous.';
const ACCESS_DENIED_HINT = `${ACCESS_DENIED} Si votre compte y est autorisé, activez le modèle de l'équipe dans « Paramètres ».`;
const FOUNDRY_DENIED = "Accès au modèle de l'équipe (Foundry) refusé ou indisponible. Réessayez plus tard ou contactez l'administrateur.";
const NANO_AIU_PER_AIU = 1_000_000_000;
const STEP_LOG_MAX = 150;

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
    const rates = ratesFor(modelName);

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

// Message d'accès refusé adapté au moteur ; undefined si l'échec n'est pas une erreur d'authentification.
export const denied = (engine, failure) => {
  if (engine === 'foundry') return /401|403|PermissionDenied|AuthenticationFailed|credential/i.test(failure) ? FOUNDRY_DENIED : undefined;
  if (!/401|Bad credentials|No GitHub OAuth token/i.test(failure)) return undefined;
  return process.env.FOUNDRY_ENDPOINT ? ACCESS_DENIED_HINT : ACCESS_DENIED;
};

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

export function createJob({ id, owner, token, brief, kind = 'video', input, steps, prepare }) {
  const job = {
    id,
    owner,
    token,
    engine: isFoundryToken(token) ? 'foundry' : 'copilot',
    brief,
    input,
    kind,
    prepare,
    status: 'queued',
    steps: (steps ?? (kind === 'analyze' ? [{ id: 'analyse', label: 'Analyse du code' }] : stepsFor(brief.logoMode))).map((s) => ({ ...s, state: 'todo', log: [] })),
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
  if (!job.prepare) return start(job);
  job.prepare().then(
    (res) => {
      if (res?.warning) job.log.push(res.warning);
      setStep(job, 'analyse');
      start(job);
    },
    (e) => {
      running--;
      job.status = 'error';
      job.error = e.message;
      if (e.detail) job.log.push(e.detail);
      delete job.token;
      publish(job, { type: 'end', job: publicView(job) });
      pump();
    },
  );
}

function start(job) {
  const env = { ...process.env, STUDIO_JOB_DIR: jobDir(job.id), STUDIO_MODE: job.kind };
  for (const k of SECRETS) delete env[k];
  if (job.brief.model) env.STUDIO_MODEL = job.brief.model; // déjà validé contre la liste autorisée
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
      const step = job.steps[Math.max(job.stepIdx, 0)];
      const text = `${new Date().toLocaleTimeString('fr-FR')}  ${ev.text}`;
      step.log.push(text);
      if (step.log.length > STEP_LOG_MAX) step.log.shift();
      publish(job, { type: 'log', step: step.id, text });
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
      if (failure) throw new Error(denied(job.engine, failure) ?? failure);
      if (job.kind === 'analyze') job.analysis = readAnalysis(jobDir(job.id));
      else {
        setStep(job, 'package');
        job.result = buildResult(jobDir(job.id), job.brief.duration, job.brief.status);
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
