// Lance worker.mjs dans un processus enfant. Le jeton est écrit sur la première ligne de stdin,
// puis le worker écrit une ligne JSON par événement sur stdout. Le jeton n'entre ni dans l'env ni dans argv.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_MODEL } from './models.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const WORKER = join(here, 'worker.mjs');
export const DEFAULT_TIMEOUT_MS = 25 * 60_000;
const KILL_GRACE_MS = 10_000;
// Variables d'environnement jamais transmises au worker (il reçoit le jeton par stdin).
const SECRET_ENV = /SECRET|TOKEN|PASSWORD|API_KEY/i;

export function workerEnv({ jobDir, skillDir, sourcePath, style, prompt = '', model = DEFAULT_MODEL, timeoutMs, mode = 'image', approach = '', analysisPath = '', outputPath = '' }) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET_ENV.test(k)));
  return {
    ...env,
    WAKE_JOB_DIR: jobDir,
    WAKE_SKILL_DIR: skillDir,
    WAKE_SOURCE_PATH: sourcePath,
    WAKE_STYLE: JSON.stringify(style),
    WAKE_USER_PROMPT: prompt,
    WAKE_MODEL: model,
    WAKE_TIMEOUT_MS: String(timeoutMs),
    WAKE_MODE: mode,
    WAKE_APPROACH: approach,
    WAKE_ANALYSIS_PATH: analysisPath,
    WAKE_OUTPUT_PATH: outputPath,
    // motionmaxxing lit CHROME_PATH ; Wake fournit CHROME (utilisé par lemo-wake).
    CHROME_PATH: process.env.CHROME_PATH || process.env.CHROME || '',
  };
}

export function killTree(child) {
  const signal = (sig) => {
    try {
      if (process.platform === 'win32') child.kill(sig);
      else process.kill(-child.pid, sig);
    } catch {
      // Le processus est déjà terminé.
    }
  };
  signal('SIGTERM');
  setTimeout(() => signal('SIGKILL'), KILL_GRACE_MS).unref();
}

// Message d'échec quand le worker s'arrête sans avoir émis d'erreur : code, signal et dernière ligne de stderr.
export function describeExit(code, signal, stderrTail = '') {
  const derniere = String(stderrTail).split('\n').map((l) => l.trim()).filter(Boolean).pop() ?? '';
  const etat = `code ${code ?? '—'}${signal ? `, signal ${signal}` : ''}`;
  return `La génération a échoué : le worker s'est arrêté (${etat})${derniere ? ` — ${derniere.slice(0, 300)}` : ''}.`;
}

// Message d'échec quand le SDK signale une erreur de session (quota, modèle, authentification) avant de s'arrêter.
export function describeSessionError(error, fallback) {
  const message = String(error ?? '').trim();
  return message ? `Génération interrompue par le service Copilot : ${message}`.slice(0, 300) : fallback;
}

// Démarre le worker d'un job. onEnd(ok, message) est appelé une seule fois :
// ok seulement si le worker a émis « done » et quitté avec le code 0.
export function startWorker({ token, jobDir, skillDir, sourcePath, style, prompt = '', model = DEFAULT_MODEL, timeoutMs = DEFAULT_TIMEOUT_MS, mode, approach, analysisPath, outputPath, onEvent = () => {}, onEnd = () => {} }) {
  if (!token) throw new Error('Jeton GitHub absent.');
  const child = spawn(process.execPath, [WORKER], {
    env: workerEnv({ jobDir, skillDir, sourcePath, style, prompt, model, timeoutMs, mode, approach, analysisPath, outputPath }),
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });

  let sawDone = false;
  let lastError = null;
  let settled = false;
  let stderrTail = '';
  const timer = setTimeout(() => {
    lastError = 'Délai dépassé.';
    killTree(child);
  }, timeoutMs + KILL_GRACE_MS);

  // stderr du worker : gardé pour expliquer une fin sans erreur, et recopié dans les logs du conteneur.
  child.stderr.on('data', (chunk) => {
    stderrTail = (stderrTail + chunk).slice(-2000);
    process.stderr.write(chunk);
  });

  createInterface({ input: child.stdout }).on('line', (line) => {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (event?.type === 'done') sawDone = true;
    if (event?.type === 'error') lastError = event.message;
    onEvent(event);
  });

  // Le worker peut quitter avant de lire le jeton : l'erreur d'écriture est alors sans objet.
  child.stdin.on('error', () => {});
  child.stdin.end(`${token}\n`);

  const finish = (code, signal = null) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    const ok = code === 0 && sawDone;
    onEnd(ok, ok ? null : lastError ?? describeExit(code, signal, stderrTail));
  };
  child.on('error', (err) => {
    stderrTail += `\n${err.message}`;
    finish(1);
  });
  child.on('close', (code, signal) => finish(code, signal));

  return { child };
}
