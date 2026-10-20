// API HTTP de StoryBoard, montée sous /api/sparkgen. Le worker, le jeton et l'amélioration de script sont injectables (tests sans réseau).
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { serve } from '@hono/node-server';
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import { requireSession } from '@sparks/auth';
import { activeJobId, cancelJob, createJob, endJob, getJob, readStoryboard } from './jobs.mjs';
import { STORYBOARD_LIMITS } from './storyboard.mjs';
import { buildImproveScriptPrompt } from './prompts.mjs';
import { createSdkAsk } from './worker.mjs';
import { killTree, startWorker as defaultStartWorker } from './runner.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const WEB_DIST = fileURLToPath(new URL('../web/dist', import.meta.url));

const MAX_BODY_BYTES = 100_000;
// Une maquette par scène, l'une après l'autre : le délai couvre le plan puis jusqu'à 12 maquettes.
const WORKER_TIMEOUT_MS = 20 * 60_000;
const EVENT_LIMIT = 20;
// Messages d'erreur des modules existants qui signalent un conflit d'état (409).
const CONFLICT = /déjà en cours/;
const JOB_ERRORS = { 'Identifiant de job invalide.': 400, 'Job introuvable.': 404 };

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clip = (v) => (typeof v === 'string' ? v.slice(0, 500) : undefined);

// Seuls ces champs sortent via l'API : pas de journal brut du worker.
function sanitizeEvent(event) {
  if (event?.type === 'error') return { type: 'error', message: clip(event.message) };
  if (event?.type === 'log' || event?.type === 'warning') return { type: event.type, text: clip(event.text) };
  if (event?.type === 'step') return { type: 'step', id: clip(event.id) };
  if (event?.type === 'done') return { type: 'done' };
  return null;
}

// Répond { error } avec le statut adapté au message : erreurs de job, conflits, sinon le statut par défaut.
function fail(c, err, fallback = 500) {
  const message = err instanceof Error ? err.message : '';
  if (JOB_ERRORS[message]) return c.json({ error: message }, JOB_ERRORS[message]);
  if (CONFLICT.test(message)) return c.json({ error: message }, 409);
  if (fallback >= 500) return c.json({ error: 'Erreur interne.' }, 500);
  return c.json({ error: message }, fallback);
}

// Lit le script du corps JSON : texte non vide, au plus scriptMax caractères.
async function readScript(c) {
  const body = await c.req.json().then((v) => (isPlainObject(v) ? v : {}), () => ({}));
  const script = typeof body.script === 'string' ? body.script.trim() : '';
  if (script === '') return { error: 'Écrivez un script.' };
  if (script.length > STORYBOARD_LIMITS.scriptMax) return { error: `Script limité à ${STORYBOARD_LIMITS.scriptMax} caractères.` };
  return { script };
}

const stripFence = (text) => {
  const raw = String(text ?? '').trim();
  return (raw.match(/^```[a-z]*\s*([\s\S]*?)```$/i)?.[1] ?? raw).trim();
};

// Appel IA synchrone dans un dossier temporaire (le SDK y range son état), supprimé ensuite.
async function defaultImprove({ token, prompt, dir }) {
  mkdirSync(dir, { recursive: true });
  const work = mkdtempSync(join(dir, 'improve-'));
  const sdk = createSdkAsk({ token, jobDir: work });
  try {
    return await sdk.ask(prompt);
  } finally {
    await sdk.stop();
    rmSync(work, { recursive: true, force: true });
  }
}

export function createApp({
  jobsDir = process.env.SPARKGEN_JOBS_DIR ?? join(here, '..', '.jobs'),
  startWorker = defaultStartWorker,
  improveScript = defaultImprove,
} = {}) {
  const app = new Hono();
  const api = new Hono();
  // Journal d'événements en mémoire, par job (comme l'état des jobs).
  const states = new Map();
  // Un seul « Améliorer » à la fois par compte.
  const improving = new Set();
  // Processus worker des jobs en cours, pour pouvoir les tuer à l'annulation.
  const workers = new Map();

  const cancel = (jobId) => {
    if (!cancelJob(jobId)) return;
    const child = workers.get(jobId);
    if (child) killTree(child);
    workers.delete(jobId);
  };

  const record = (jobId, event) => {
    const entry = sanitizeEvent(event);
    if (!entry) return;
    const state = states.get(jobId) ?? { events: [], error: null };
    state.events = [...state.events, entry].slice(-EVENT_LIMIT);
    if (entry.type === 'error') state.error = entry.message ?? null;
    states.set(jobId, state);
  };

  // La connexion GitHub est faite par l'app `sparks` ; ici on ne lit que le cookie de session partagé.
  app.use('/api/*', requireSession);

  api.use(
    '*',
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'Requête trop volumineuse.' }, 413) }),
  );

  api.post('/script/improve', async (c) => {
    const { script, error } = await readScript(c);
    if (error) return c.json({ error }, 400);
    const { account, token } = c.get('user');
    if (improving.has(account)) return c.json({ error: 'Amélioration déjà en cours.' }, 409);
    improving.add(account);
    try {
      const reply = await improveScript({ token, prompt: buildImproveScriptPrompt({ script }), dir: jobsDir });
      const improved = stripFence(reply).slice(0, STORYBOARD_LIMITS.scriptMax);
      if (improved === '') return c.json({ error: 'Réponse du modèle vide.' }, 502);
      return c.json({ script: improved });
    } catch {
      return c.json({ error: 'Amélioration impossible.' }, 502);
    } finally {
      improving.delete(account);
    }
  });

  api.post('/storyboards', async (c) => {
    const { script, error } = await readScript(c);
    if (error) return c.json({ error }, 400);

    const { account, token } = c.get('user');
    // Un nouveau « Suivant » remplace la génération précédente du compte (un seul job actif par compte).
    const running = activeJobId(account);
    if (running) cancel(running);
    let job;
    try {
      job = createJob({ account, dir: jobsDir });
    } catch (err) {
      return fail(c, err);
    }
    try {
      writeFileSync(join(job.dir, 'request.json'), JSON.stringify({ script }));
      // Si le lancement échoue, le job est terminé en erreur pour ne pas bloquer le compte.
      const worker = startWorker({
        mode: 'storyboard',
        jobId: job.id,
        jobDir: job.dir,
        token,
        timeoutMs: WORKER_TIMEOUT_MS,
        onEvent: (e) => record(job.id, e),
        onEnd: () => workers.delete(job.id),
      });
      if (worker?.child) workers.set(job.id, worker.child);
    } catch (err) {
      endJob(job.id, 'error');
      return fail(c, err);
    }
    return c.json({ id: job.id }, 202);
  });

  api.post('/jobs/:id/cancel', (c) => {
    try {
      const job = getJob(c.req.param('id'));
      if (job.account !== c.get('user').account) throw new Error('Job introuvable.');
      cancel(job.id);
      return c.json({ status: getJob(job.id).status });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  // Un job appartient au compte GitHub qui l'a créé : un autre compte obtient « introuvable ».
  api.get('/jobs/:id', (c) => {
    try {
      const job = getJob(c.req.param('id'));
      if (job.account !== c.get('user').account) throw new Error('Job introuvable.');
      const state = states.get(job.id) ?? { events: [], error: null };
      return c.json({
        id: job.id,
        status: job.status,
        events: state.events,
        error: state.error,
        storyboard: readStoryboard(job.id),
      });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  app.route('/api/sparkgen', api);
  // Front compilé servi par l'API, comme Studio (conteneur : une seule origine).
  app.use('/*', serveStatic({ root: relative(process.cwd(), WEB_DIST).replaceAll('\\', '/') || '.' }));
  app.get('*', (c) =>
    existsSync(join(WEB_DIST, 'index.html'))
      ? c.html(readFileSync(join(WEB_DIST, 'index.html'), 'utf8'))
      : c.text('Front non construit : npm run build.', 404),
  );
  app.notFound((c) => c.json({ error: 'Introuvable.' }, 404));
  app.onError((_err, c) => c.json({ error: 'Erreur interne.' }, 500));
  return app;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.SPARKGEN_PORT) || 3002;
  serve({ fetch: createApp().fetch, port });
  console.log(`StoryBoard API : http://localhost:${port}/api/sparkgen`);
}
