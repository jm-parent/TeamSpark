// Lance worker.mjs dans un processus enfant. Protocole : le jeton est écrit sur la première ligne de stdin,
// puis le worker écrit une ligne JSON par événement sur stdout. Le jeton n'entre ni dans l'env ni dans argv.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { endJob } from './jobs.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const WORKER = join(here, 'worker.mjs');
const DEFAULT_TIMEOUT_MS = 10 * 60_000;
const KILL_GRACE_MS = 10_000;
// Variables d'environnement jamais transmises au worker (il reçoit le jeton par stdin).
const SECRET_ENV = /SECRET|TOKEN|PASSWORD|API_KEY/i;

export function workerEnv({ mode, jobDir, timeoutMs, engine }) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET_ENV.test(k)));
  return { ...env, SPARKGEN_MODE: mode, SPARKGEN_JOB_DIR: jobDir, SPARKGEN_TIMEOUT_MS: String(timeoutMs), ...(engine ? { SPARKGEN_ENGINE: engine } : {}) };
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

// Démarre un worker pour un job. endJob est appelé à la fin : 'done' seulement si le worker a émis
// « done » et quitté avec le code 0. `settleJob: false` (rendu vidéo) laisse le statut du job tel quel.
export function startWorker({ mode, jobId, jobDir, token, engine, timeoutMs = DEFAULT_TIMEOUT_MS, settleJob = true, onEvent = () => {}, onEnd = () => {} }) {
  if (!token) throw new Error('Jeton Copilot absent.');
  const child = spawn(process.execPath, [WORKER], {
    env: workerEnv({ mode, jobDir, timeoutMs, engine }),
    stdio: ['pipe', 'pipe', 'inherit'],
    detached: process.platform !== 'win32',
  });

  let sawDone = false;
  let settled = false;
  const timer = setTimeout(() => {
    onEvent({ type: 'error', message: 'Délai dépassé.' });
    killTree(child);
  }, timeoutMs);

  createInterface({ input: child.stdout }).on('line', (line) => {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      return;
    }
    if (event?.type === 'done') sawDone = true;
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
    if (settleJob) endJob(jobId, ok ? 'done' : 'error');
    onEnd(ok);
  };
  child.on('error', () => finish(1));
  child.on('close', (code) => finish(code));

  return { child };
}
