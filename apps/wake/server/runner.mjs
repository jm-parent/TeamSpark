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

// Démarre le worker d'un job. onEnd(ok, message) est appelé une seule fois :
// ok seulement si le worker a émis « done » et quitté avec le code 0.
export function startWorker({ token, jobDir, skillDir, sourcePath, style, prompt = '', model = DEFAULT_MODEL, timeoutMs = DEFAULT_TIMEOUT_MS, mode, approach, analysisPath, outputPath, onEvent = () => {}, onEnd = () => {} }) {
  if (!token) throw new Error('Jeton GitHub absent.');
  const child = spawn(process.execPath, [WORKER], {
    env: workerEnv({ jobDir, skillDir, sourcePath, style, prompt, model, timeoutMs, mode, approach, analysisPath, outputPath }),
    stdio: ['pipe', 'pipe', 'inherit'],
    detached: process.platform !== 'win32',
  });

  let sawDone = false;
  let lastError = null;
  let settled = false;
  const timer = setTimeout(() => {
    lastError = 'Délai dépassé.';
    killTree(child);
  }, timeoutMs + KILL_GRACE_MS);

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

  const finish = (code) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    const ok = code === 0 && sawDone;
    onEnd(ok, ok ? null : lastError ?? 'La génération a échoué.');
  };
  child.on('error', () => finish(1));
  child.on('close', (code) => finish(code));

  return { child };
}
