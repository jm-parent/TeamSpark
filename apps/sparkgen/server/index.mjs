// API HTTP de StoryBoard, montée sous /api/sparkgen. Le worker, le jeton et l'amélioration de script sont injectables (tests sans réseau).
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { serve } from '@hono/node-server';
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import { requireSession } from '@sparks/auth';
import { activeJobId, cancelJob, createJob, endJob, getJob, readStoryboard } from './jobs.mjs';
import { STORYBOARD_LIMITS } from './storyboard.mjs';
import { buildImproveScriptPrompt } from './prompts.mjs';
import { createSdkAsk } from './worker.mjs';
import { killTree, startWorker as defaultStartWorker } from './runner.mjs';
import { averagesOf, buildRecord, byLogin, createUsageStore, toCsv, totalsOf } from './usage.mjs';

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
async function defaultImprove({ token, prompt, dir, onUsage }) {
  mkdirSync(dir, { recursive: true });
  const work = mkdtempSync(join(dir, 'improve-'));
  const sdk = createSdkAsk({ token, jobDir: work, onUsage });
  try {
    return await sdk.ask(prompt, 'improve');
  } finally {
    await sdk.stop();
    rmSync(work, { recursive: true, force: true });
  }
}

const parseAdmins = (csv = '') => new Set(csv.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
const LIST_LIMIT = 100;
const summaryOf = (r) => ({
  id: r.id,
  kind: r.kind,
  status: r.status,
  endedAt: r.endedAt,
  scenes: r.scenes,
  calls: r.usage.calls,
  inputTokens: r.usage.inputTokens,
  outputTokens: r.usage.outputTokens,
  aiu: r.usage.aiu,
  byStep: r.usage.byStep,
});

export function createApp({
  jobsDir = process.env.SPARKGEN_JOBS_DIR ?? join(here, '..', '.jobs'),
  startWorker = defaultStartWorker,
  improveScript = defaultImprove,
  usageStore = createUsageStore({
    url: process.env.SPARKGEN_USAGE_URL,
    dir: process.env.SPARKGEN_USAGE_DIR ?? join(here, '..', '.usage'),
  }),
  admins = parseAdmins(process.env.STUDIO_ADMINS),
} = {}) {
  const app = new Hono();
  const api = new Hono();
  // Journal d'événements en mémoire, par job (comme l'état des jobs).
  const states = new Map();
  // Un seul « Améliorer » à la fois par compte.
  const improving = new Set();
  // Processus worker des jobs en cours, pour pouvoir les tuer à l'annulation.
  const workers = new Map();
  // Appels IA d'un job en cours, archivés à la fin du job.
  const usageEvents = new Map();
  // Durées des appels IA réussis d'un job en cours, par étape, archivées à la fin du job.
  const timingEvents = new Map();
  const isAdmin = (login) => admins.has(String(login ?? '').toLowerCase());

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

  // Journal serveur seulement (pas de compte) : le suivi par compte passe par l'archive.
  const addUsage = (jobId, event) => {
    usageEvents.set(jobId, [...(usageEvents.get(jobId) ?? []), event]);
    console.log(`[storyboard] ${event.step} · ${event.model ?? '?'} · ${event.inputTokens ?? '?'} entrée · ${event.outputTokens ?? '?'} sortie · ${event.totalNanoAiu ?? '?'} nano-AIU`);
  };

  // Durée cumulée par étape : une étape rejouée (nouvel essai du plan) additionne ses appels réussis.
  const addTiming = (jobId, { step, durationMs }) => {
    const timings = timingEvents.get(jobId) ?? {};
    timings[step] = (timings[step] ?? 0) + durationMs;
    timingEvents.set(jobId, timings);
  };

  const archive = async (record) => {
    try {
      await usageStore.archive(record);
    } catch (err) {
      console.error('[storyboard] archive de consommation impossible :', err.message);
    }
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
    const { account, login, token } = c.get('user');
    if (improving.has(account)) return c.json({ error: 'Amélioration déjà en cours.' }, 409);
    improving.add(account);
    const events = [];
    let status = 'error';
    const started = Date.now();
    try {
      const reply = await improveScript({
        token,
        prompt: buildImproveScriptPrompt({ script }),
        dir: jobsDir,
        onUsage: (u) => {
          events.push(u);
          console.log(`[storyboard] ${u.step} · ${u.model ?? '?'} · ${u.inputTokens ?? '?'} entrée · ${u.outputTokens ?? '?'} sortie · ${u.totalNanoAiu ?? '?'} nano-AIU`);
        },
      });
      const improved = stripFence(reply).slice(0, STORYBOARD_LIMITS.scriptMax);
      if (improved === '') return c.json({ error: 'Réponse du modèle vide.' }, 502);
      status = 'done';
      return c.json({ script: improved });
    } catch {
      return c.json({ error: 'Amélioration impossible.' }, 502);
    } finally {
      improving.delete(account);
      // Durée seulement pour un résultat utilisable, comme les autres temps.
      const durationMs = status === 'done' ? Date.now() - started : null;
      await archive(buildRecord({ id: randomUUID(), account, login, kind: 'improve', status, events, durationMs }));
    }
  });

  api.post('/storyboards', async (c) => {
    const { script, error } = await readScript(c);
    if (error) return c.json({ error }, 400);

    const { account, login, token } = c.get('user');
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
      const startedAt = Date.now();
      // Si le lancement échoue, le job est terminé en erreur pour ne pas bloquer le compte.
      const worker = startWorker({
        mode: 'storyboard',
        jobId: job.id,
        jobDir: job.dir,
        token,
        timeoutMs: WORKER_TIMEOUT_MS,
        onEvent: (e) => {
          if (e?.type === 'usage') addUsage(job.id, e);
          else if (e?.type === 'timing') addTiming(job.id, e);
          else record(job.id, e);
        },
        onEnd: () => {
          workers.delete(job.id);
          // Appelé après la fin du job : le statut et les scènes sont déjà à jour.
          const events = usageEvents.get(job.id) ?? [];
          usageEvents.delete(job.id);
          const timings = timingEvents.get(job.id) ?? {};
          timingEvents.delete(job.id);
          const status = getJob(job.id).status;
          const scenes = readStoryboard(job.id)?.scenes?.length ?? 0;
          const durationMs = status === 'done' ? Date.now() - startedAt : null;
          archive(buildRecord({ id: job.id, account, login, kind: 'storyboard', status, scenes, events, durationMs, timings }));
        },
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

  // Consommation du compte : liste récente et totaux de toutes ses générations.
  api.get('/usage', async (c) => {
    const { account, login } = c.get('user');
    const records = await usageStore.forAccount(account);
    const newest = [...records].sort((a, b) => b.endedAt.localeCompare(a.endedAt));
    return c.json({
      records: newest.slice(0, LIST_LIMIT).map(summaryOf),
      totals: totalsOf(records),
      admin: isAdmin(login),
    });
  });

  // Consommation de toutes les générations, par compte. Réservé aux administrateurs (STUDIO_ADMINS).
  api.get('/admin/stats', async (c) => {
    if (!isAdmin(c.get('user').login)) return c.json({ error: 'Réservé aux administrateurs.' }, 403);
    const records = await usageStore.all();
    if (c.req.query('format') === 'csv') {
      c.header('Content-Type', 'text/csv; charset=utf-8');
      c.header('Content-Disposition', 'attachment; filename="storyboard-consommation.csv"');
      // BOM : Excel lit l'UTF-8 correctement.
      return c.body('\uFEFF' + toCsv(records));
    }
    return c.json({ totals: totalsOf(records), byLogin: byLogin(records), averages: averagesOf(records) });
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
