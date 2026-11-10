import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { buildResult } from './package.mjs';
import { readAnalysis } from './analysis.mjs';
import { isFoundryToken } from './foundry.mjs';
import { createNarrator } from './narrator.mjs';
import { USD_TO_EUR, ratesFor } from './pricing.mjs';

const WORKER = process.env.STUDIO_WORKER ?? fileURLToPath(new URL('./worker.mjs', import.meta.url)); // STUDIO_WORKER : substitut pour les tests
const JOBS_ROOT = process.env.STUDIO_JOBS_DIR ?? join(tmpdir(), 'teamspark-studio');
const MAX_RUNNING = Number(process.env.STUDIO_MAX_JOBS ?? 5);
const MAX_PER_ACCOUNT = Number(process.env.STUDIO_MAX_JOBS_PER_ACCOUNT ?? 5);
// Plafond propre à Foundry : le TPM du déploiement est partagé par tous les jobs (≈ 350 k TPM par génération active).
const FOUNDRY_MAX_RUNNING = Number(process.env.FOUNDRY_MAX_RUNNING ?? 3);
export const ACCOUNT_LIMIT_MESSAGE = `Trop de procédures en cours pour ce compte (${MAX_PER_ACCOUNT} maximum). Attendez qu’une se termine.`;
const TTL_MS = 2 * 3600_000;
const JOB_TIMEOUT_MS = 40 * 60_000;
const ANALYZE_TIMEOUT_MS = 10 * 60_000;
const SECRETS = ['SESSION_SECRET', 'GITHUB_CLIENT_SECRET', 'GITHUB_CLIENT_ID'];
const ACCESS_DENIED = 'Accès GitHub Copilot refusé : jeton expiré ou compte sans abonnement Copilot. Reconnectez-vous.';
const ACCESS_DENIED_HINT = `${ACCESS_DENIED} Si votre compte y est autorisé, activez le modèle de l'équipe dans « Paramètres ».`;
const FOUNDRY_DENIED = "Accès au modèle de l'équipe (Foundry) refusé ou indisponible. Réessayez plus tard ou contactez l'administrateur.";
const QUOTA_REACHED = "Quota du modèle de l'équipe (Foundry) atteint : réessayez dans quelques minutes.";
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
let archiver = () => {};
const queue = [];
let running = 0;
let runningFoundry = 0;

// Message d'accès refusé adapté au moteur ; undefined si l'échec n'est pas une erreur d'authentification.
export const denied = (engine, failure) => {
  if (engine === 'foundry') return /401|403|PermissionDenied|AuthenticationFailed|credential/i.test(failure) ? FOUNDRY_DENIED : undefined;
  if (!/401|Bad credentials|No GitHub OAuth token/i.test(failure)) return undefined;
  return process.env.FOUNDRY_ENDPOINT ? ACCESS_DENIED_HINT : ACCESS_DENIED;
};

// Limitation de débit (429) : message clair à la place de la réponse brute du SDK ; undefined sinon.
export const quotaReached = (failure) => (/\b429\b|rate.?limit/i.test(String(failure ?? '')) ? QUOTA_REACHED : undefined);

// Historique : appelé quand un job est terminé (réussi ou en erreur), sans bloquer ni faire échouer le runner.
export const setArchiver = (fn) => void (archiver = fn);
const archive = (job) => Promise.resolve().then(() => archiver(job)).catch((e) => console.error('Archivage de la session impossible :', e.message));

// Job restauré depuis l'historique : lecture seule, nettoyé du disque par le TTL habituel.
export const adopt = (job) => void jobs.set(job.id, job);
export const forget = (id, owner) => {
  const job = getJob(id, owner);
  if (job && (job.status === 'queued' || job.status === 'running')) return false;
  jobs.delete(id);
  rmSync(jobDir(id), { recursive: true, force: true });
  return true;
};

export const jobDir = (id) => join(JOBS_ROOT, id);
export const newJobDir = (id) => (mkdirSync(jobDir(id), { recursive: true }), jobDir(id));

const stepsFor = (logoMode) => [
  ...(logoMode === 'ai' ? [{ id: 'logo', label: 'Logo' }] : []),
  { id: 'plan', label: 'Lecture du projet et scénario' },
  { id: 'video-compose', label: 'Composition de la vidéo' },
  { id: 'video-render', label: 'Rendu de la vidéo' },
  { id: 'fiche', label: 'Rédaction de la fiche project.md' },
  { id: 'package', label: 'Contrôle et archive' },
];

const publish = (job, ev) => {
  for (const fn of job.listeners) fn(ev);
};

// Met à jour l'état des étapes et renvoie le curseur. Le curseur ne recule jamais : l'agent peut relancer un rendu.
// Un `done` ne valide que l'étape courante ; une étape déjà dépassée n'est plus modifiée.
export function applyStep(steps, stepIdx, id, { done = false, now = Date.now() } = {}) {
  const i = steps.findIndex((s) => s.id === id);
  if (i < 0 || i < stepIdx) return stepIdx;
  if (done) {
    const s = steps[i];
    if (i === stepIdx && s.state === 'running') (s.state = 'done'), (s.endedAt = now);
    return stepIdx;
  }
  steps.forEach((s, k) => {
    const state = k < i ? 'done' : k === i ? 'running' : 'todo';
    if (state === 'running' && s.state !== 'running') s.startedAt = now;
    if (state === 'done' && s.state !== 'done') s.endedAt = now;
    s.state = state;
  });
  return i;
}

const setStep = (job, id, opts) => {
  job.stepIdx = applyStep(job.steps, job.stepIdx, id, opts);
  publish(job, { type: 'steps', steps: job.steps });
};

// Étape destinataire d'un log ou d'un usage : celle que le worker désigne, sinon l'étape courante de la piste vidéo.
const stepFor = (job, id) => job.steps.find((s) => s.id === id) ?? job.steps[Math.max(job.stepIdx, 0)];

// Tue le worker et tout ce qu'il a lancé (CLI Copilot, rendu, Chrome) : le groupe de processus, puis SIGKILL si besoin.
const killTree = (child, force = true) => {
  const send = (sig) => {
    try {
      process.platform === 'win32' ? child.kill(sig) : process.kill(-child.pid, sig);
    } catch {
      /* déjà terminé */
    }
  };
  send('SIGTERM');
  if (force) setTimeout(() => send('SIGKILL'), 10_000).unref();
};

export function createJob({ id, owner, token, brief, kind = 'video', flow, input, steps, prepare }) {
  const job = {
    id,
    owner,
    token,
    engine: isFoundryToken(token) ? 'foundry' : 'copilot',
    brief,
    input,
    kind,
    flow,
    prepare,
    status: 'queued',
    steps: (steps ?? (kind === 'analyze' ? [{ id: 'analyse', label: 'Analyse du code' }] : stepsFor(brief.logoMode))).map((s) => ({ ...s, state: 'todo', log: [] })),
    log: [],
    usageEvents: [],
    stepIdx: -1,
    listeners: new Set(),
    createdAt: Date.now(),
    narrator: kind === 'analyze' ? createNarrator({ token, model: brief.model }) : undefined,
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

export const hasJob = (id) => jobs.has(id);

// Générations vidéo en cours d'un compte, pour les retrouver dans l'historique après avoir fermé l'onglet.
export const activeJobs = (owner) =>
  [...jobs.values()]
    .filter((j) => j.owner === owner && j.kind !== 'analyze' && (j.status === 'queued' || j.status === 'running'))
    .map((j) => ({
      id: j.id,
      kind: 'video',
      status: j.status,
      title: j.brief.title,
      step: j.steps[Math.max(j.stepIdx, 0)]?.label,
      createdAt: j.startedAt ?? j.createdAt,
      updatedAt: Date.now(),
      expiresAt: null,
    }));

// Analyses et générations partagent le même plafond par compte ; les autres comptes ne sont pas concernés.
// `needed` : nombre de jobs qu'on veut créer d'un coup (la comparaison en lance trois).
export const atAccountLimit = (owner, needed = 1) =>
  [...jobs.values()].filter((j) => j.owner === owner && (j.status === 'queued' || j.status === 'running')).length + needed > MAX_PER_ACCOUNT;

// Fin de job : durée totale, fin de l'étape en cours, coût en tokens de chaque étape (les événements d'usage portent l'étape active).
const finish = (job) => {
  job.narrator?.stop();
  job.endedAt = Date.now();
  job.durationMs = job.endedAt - (job.startedAt ?? job.createdAt);
  for (const s of job.steps) {
    if (s.startedAt && !s.endedAt) s.endedAt = job.endedAt;
    s.usage = summarizeUsage(job.usageEvents.filter((e) => e.step === s.id));
  }
};

export const publicView = ({ id, status, steps, log, error, result, analysis, brief, usage, durationMs, narrator }) => ({
  id,
  status,
  durationMs,
  steps,
  log: log.slice(-50),
  say: narrator?.recent() ?? [],
  error,
  title: brief.title,
  analysis,
  usage,
  result: result && {
    slug: result.slug,
    partial: result.partial,
    projectMd: result.projectMd,
    files: result.files,
    extras: result.extras,
    shareCopy: result.shareCopy,
    omitted: result.omitted,
    warnings: result.warnings,
    videoSeconds: result.videoSeconds,
  },
});

const canRun = (job) => job.engine !== 'foundry' || runningFoundry < FOUNDRY_MAX_RUNNING;

function pump() {
  while (running < MAX_RUNNING) {
    const i = queue.findIndex(canRun);
    if (i < 0) break;
    run(queue.splice(i, 1)[0]);
  }
}

// Libère les compteurs du job (une seule fois par job, quel que soit le chemin de fin).
function release(job) {
  running--;
  if (job.engine === 'foundry') runningFoundry--;
}

function run(job) {
  running++;
  if (job.engine === 'foundry') runningFoundry++;
  job.status = 'running';
  job.startedAt = Date.now();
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
      release(job);
      job.status = 'error';
      job.error = e.message;
      if (e.detail) job.log.push(e.detail);
      delete job.token;
      finish(job);
      delete job.usageEvents;
      archive(job);
      publish(job, { type: 'end', job: publicView(job) });
      pump();
    },
  );
}

function start(job) {
  const env = { ...process.env, STUDIO_JOB_DIR: jobDir(job.id), STUDIO_MODE: job.kind, STUDIO_TIMEOUT_MS: String(JOB_TIMEOUT_MS) };
  for (const k of SECRETS) delete env[k];
  if (job.brief.model) env.STUDIO_MODEL = job.brief.model; // déjà validé contre la liste autorisée
  if (job.brief.videoEngine) env.STUDIO_VIDEO_ENGINE = job.brief.videoEngine; // idem, contrôlé par availableVideoEngines
  const child = spawn(process.execPath, [WORKER], { env, stdio: ['pipe', 'pipe', 'inherit'], detached: process.platform !== 'win32' });
  child.stdin.end(job.token + '\n'); // le token ne transite ni par l'environnement ni par la ligne de commande
  delete job.token;

  let failure;
  const warnings = [];
  const timer = setTimeout(() => {
    failure = 'Délai dépassé.';
    killTree(child);
  }, job.kind === 'analyze' ? ANALYZE_TIMEOUT_MS : JOB_TIMEOUT_MS);

  createInterface({ input: child.stdout }).on('line', (line) => {
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      return;
    }
    if (ev.type === 'step') setStep(job, ev.id, { done: ev.done === true });
    else if (ev.type === 'warning' && typeof ev.text === 'string') warnings.push(ev.text.slice(0, 300));
    else if (ev.type === 'log') {
      job.log.push(ev.text);
      const step = stepFor(job, ev.step);
      const text = `${new Date().toLocaleTimeString('fr-FR')}  ${ev.text}`;
      step.log.push(text);
      if (step.log.length > STEP_LOG_MAX) step.log.shift();
      publish(job, { type: 'log', step: step.id, text });
      job.narrator?.push(ev.text);
    } else if (ev.type === 'usage' && ev.data && typeof ev.data === 'object') job.usageEvents.push({ ...ev.data, step: stepFor(job, ev.step).id });
    else if (ev.type === 'error') failure = ev.message;
  });

  child.on('close', (code) => {
    clearTimeout(timer);
    release(job);
    killTree(child, false); // ne laisse pas de rendu ou de Chrome orphelin derrière un worker terminé
    job.usage = summarizeUsage(job.usageEvents);
    try {
      if (code !== 0 && !failure) failure = `Le processus de génération s'est arrêté (code ${code}).`;
      if (failure) throw new Error(denied(job.engine, failure) ?? quotaReached(failure) ?? failure);
      if (job.kind === 'analyze') job.analysis = readAnalysis(jobDir(job.id));
      else {
        setStep(job, 'package');
        job.result = buildResult(jobDir(job.id), job.brief.duration, job.brief.status, { brief: job.brief });
        job.result.warnings.push(...warnings);
      }
      job.steps.forEach((s) => (s.state = 'done'));
      job.status = 'done';
    } catch (e) {
      job.status = 'error';
      job.error = e.message;
      const failed = job.steps.find((s) => s.state === 'running');
      if (failed) (failed.state = 'error'), (failed.endedAt = Date.now());
      if (job.kind !== 'analyze' && !denied(job.engine, failure ?? '')) salvage(job, warnings);
    }
    finish(job);
    delete job.usageEvents;
    archive(job);
    publish(job, { type: 'end', job: publicView(job) });
    pump();
  });
}

// Échec : on montre quand même ce qui a pu être produit (fiche, logo, vidéo, plan), sans masquer l'erreur.
function salvage(job, warnings) {
  try {
    job.result = buildResult(jobDir(job.id), job.brief.duration, job.brief.status, { brief: job.brief, partial: true });
    job.result.warnings.push(...warnings);
  } catch {
    /* rien à récupérer : l'erreur seule est affichée */
  }
}

setInterval(() => {
  for (const [id, job] of jobs) {
    if (job.status !== 'queued' && job.status !== 'running' && Date.now() - job.createdAt > TTL_MS) {
      rmSync(jobDir(id), { recursive: true, force: true });
      jobs.delete(id);
    }
  }
}, 10 * 60_000).unref();
