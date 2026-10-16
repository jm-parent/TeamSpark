// API HTTP de SparkGen, montée sous /api/sparkgen. Le worker, le jeton et la régénération sont injectables (tests sans réseau).
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { serve } from '@hono/node-server';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from '@hono/node-server/serve-static';
import { mountAuth, session } from './auth.mjs';
import { createJob, endJob, getJob, readStoryboard, writeDraft, validateJob } from './jobs.mjs';
import { validateStoryboard, applyEdit } from './storyboard.mjs';
import { extractPptx, extractDocx, ExtractError } from './extract.mjs';
import { buildSceneRegeneratePrompt } from './prompts.mjs';
import { createSdkAsk, extractJson } from './worker.mjs';
import { VIDEO } from './render.mjs';
import { startWorker as defaultStartWorker } from './runner.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const WEB_DIST = fileURLToPath(new URL('../web/dist', import.meta.url));

const MAX_BODY_BYTES = 30_000_000;
const MAX_INSTRUCTION_CHARS = 2000;
const EVENT_LIMIT = 20;
const OPTION_KEYS = ['ton', 'langue', 'logo', 'imageUsage'];
const ACTIVE_STATUSES = ['queued', 'running'];
// Messages d'erreur des modules existants qui signalent un conflit d'état (409).
const CONFLICT = /validé|déjà en cours|modification refusée/;
const JOB_ERRORS = { 'Identifiant de job invalide.': 400, 'Job introuvable.': 404 };

const IMAGE_SIGNATURES = {
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  jpg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
};
IMAGE_SIGNATURES.jpeg = IMAGE_SIGNATURES.jpg;
const ALLOWED_EXTENSIONS = ['pptx', 'docx', ...Object.keys(IMAGE_SIGNATURES)];

const extOf = (name = '') => (/\.([A-Za-z0-9]+)$/.exec(name)?.[1] ?? '').toLowerCase();
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const formatSlide = (s) => `Diapositive ${s.n}\n${s.text}${s.notes ? `\nNotes : ${s.notes}` : ''}`;
const clip = (v) => (typeof v === 'string' ? v.slice(0, 500) : undefined);
const isActive = (job) => ACTIVE_STATUSES.includes(job.status);

// Seuls ces champs sortent via l'API : pas de journal brut du worker.
function sanitizeEvent(event) {
  if (event?.type === 'error') return { type: 'error', message: clip(event.message) };
  if (event?.type === 'log' || event?.type === 'warning') return { type: event.type, text: clip(event.text) };
  if (event?.type === 'step') return { type: 'step', id: clip(event.id ?? event.sceneId) };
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

async function readJson(c) {
  return c.req.json().then((v) => (isPlainObject(v) ? v : undefined), () => undefined);
}

async function defaultRegenerate({ token, prompt, jobDir }) {
  const sdk = createSdkAsk({ token, jobDir });
  try {
    return await sdk.ask(prompt);
  } finally {
    await sdk.stop();
  }
}

export function createApp({
  jobsDir = process.env.SPARKGEN_JOBS_DIR ?? join(here, '..', '.jobs'),
  startWorker = defaultStartWorker,
  regenerateScene = defaultRegenerate,
} = {}) {
  const app = new Hono();
  const api = new Hono();
  // Journal d'événements en mémoire, par job (comme l'état des jobs).
  const states = new Map();

  const record = (jobId, event) => {
    const entry = sanitizeEvent(event);
    if (!entry) return;
    const state = states.get(jobId) ?? { events: [], error: null };
    state.events = [...state.events, entry].slice(-EVENT_LIMIT);
    if (entry.type === 'error') state.error = entry.message ?? null;
    states.set(jobId, state);
  };

  // Lance le worker ; si le lancement échoue, le job est terminé en erreur pour ne pas bloquer le compte.
  const launch = (job, mode, jobDir, token) => {
    try {
      startWorker({ mode, jobId: job.id, jobDir, token, onEvent: (e) => record(job.id, e) });
    } catch (err) {
      endJob(job.id, 'error');
      throw err;
    }
  };

  // Un job appartient au compte GitHub qui l'a créé : un autre compte obtient « introuvable ».
  const jobOf = (c) => {
    const job = getJob(c.req.param('id'));
    if (job.account !== c.get('user').account) throw new Error('Job introuvable.');
    return job;
  };

  mountAuth(app);
  app.use('/api/*', async (c, next) => {
    const s = session(c);
    if (!s) return c.json({ error: 'Connexion GitHub requise.' }, 401);
    c.set('user', { ...s, account: String(s.id) });
    await next();
  });

  api.use(
    '*',
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: 'Requête trop volumineuse : 30 Mo maximum.' }, 413) }),
  );

  api.post('/inputs', async (c) => {
    let form;
    try {
      form = await c.req.parseBody({ all: true });
    } catch {
      return c.json({ error: 'Formulaire invalide.' }, 400);
    }
    const files = [form.files].flat().filter((f) => f instanceof File);
    const instruction = typeof form.instruction === 'string' ? form.instruction.trim() : '';
    if (instruction.length > MAX_INSTRUCTION_CHARS)
      return c.json({ error: `Instruction limitée à ${MAX_INSTRUCTION_CHARS} caractères.` }, 400);
    if (files.length === 0 && instruction === '') return c.json({ error: 'Ajoutez un fichier ou une instruction.' }, 400);

    // Tout est validé avant de créer le job, pour ne pas laisser de job vide en cas de refus.
    const extracts = [];
    const images = [];
    for (const [i, file] of files.entries()) {
      const name = `${i + 1}-${file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80)}`;
      const ext = extOf(file.name);
      if (!ALLOWED_EXTENSIONS.includes(ext)) return c.json({ error: 'Type de fichier non autorisé.' }, 400);
      const buf = Buffer.from(await file.arrayBuffer());
      try {
        if (ext === 'pptx') {
          extracts.push({ name, text: extractPptx(buf).slides.map(formatSlide).join('\n\n') });
        } else if (ext === 'docx') {
          extracts.push({ name, text: extractDocx(buf).paragraphs.join('\n') });
        } else if (IMAGE_SIGNATURES[ext](buf)) {
          images.push({ name, buf });
        } else {
          return c.json({ error: 'Le contenu du fichier ne correspond pas à son extension.' }, 400);
        }
      } catch (err) {
        return c.json({ error: err instanceof ExtractError ? err.message : 'Fichier illisible.' }, 400);
      }
    }

    const { account, token } = c.get('user');
    let job;
    try {
      job = createJob({ account, kind: 'storyboard', dir: jobsDir });
    } catch (err) {
      return fail(c, err);
    }
    try {
      mkdirSync(join(job.dir, 'images'), { recursive: true });
      for (const img of images) writeFileSync(join(job.dir, 'images', img.name), img.buf);
      writeFileSync(
        join(job.dir, 'request.json'),
        JSON.stringify({ extracts, images: images.map((img) => img.name), instruction }),
      );
    } catch (err) {
      endJob(job.id, 'error');
      return fail(c, err);
    }
    try {
      launch(job, 'storyboard', job.dir, token);
    } catch (err) {
      return fail(c, err);
    }
    return c.json({ id: job.id }, 202);
  });

  api.get('/jobs/:id', (c) => {
    try {
      const job = jobOf(c);
      const state = states.get(job.id) ?? { events: [], error: null };
      return c.json({
        id: job.id,
        kind: job.kind,
        status: job.status,
        events: state.events,
        error: state.error,
        storyboard: readStoryboard(job.id),
      });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  api.put('/jobs/:id/storyboard', async (c) => {
    try {
      const job = jobOf(c);
      const current = readStoryboard(job.id);
      if (current?.status === 'validated') return c.json({ error: 'Storyboard validé : modification refusée.' }, 409);
      if (isActive(job) || !current) return c.json({ error: 'Storyboard indisponible : génération en cours ou absente.' }, 409);
      const body = await readJson(c);
      if (body === undefined) return c.json({ error: 'Corps JSON invalide.' }, 400);
      const result = validateStoryboard(body);
      if (!result.ok) return c.json({ error: 'Storyboard invalide.', errors: result.errors }, 400);
      writeDraft(job.id, result.value);
      return c.json({ storyboard: readStoryboard(job.id) });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  api.post('/jobs/:id/validate', async (c) => {
    try {
      const job = jobOf(c);
      if (isActive(job)) return c.json({ error: 'Génération en cours : validation impossible.' }, 409);
      const body = await readJson(c);
      if (body === undefined) return c.json({ error: 'Corps JSON invalide.' }, 400);
      const options = Object.fromEntries(OPTION_KEYS.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
      validateJob(job.id, options);
      return c.json({ storyboard: readStoryboard(job.id) });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  api.post('/jobs/:id/render', (c) => {
    try {
      const job = jobOf(c);
      const storyboard = job.kind === 'storyboard' ? readStoryboard(job.id) : null;
      if (storyboard?.status !== 'validated') return c.json({ error: 'Storyboard non validé.' }, 409);
      const { account, token } = c.get('user');
      const render = createJob({ account, kind: 'render', dir: jobsDir });
      try {
        writeFileSync(join(render.dir, 'storyboard.json'), JSON.stringify(storyboard));
      } catch (err) {
        endJob(render.id, 'error');
        return fail(c, err);
      }
      try {
        launch(render, 'render', render.dir, token);
      } catch (err) {
        return fail(c, err);
      }
      return c.json({ id: render.id }, 202);
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  api.get('/jobs/:id/video', (c) => {
    try {
      const job = jobOf(c);
      const path = join(job.dir, VIDEO);
      if (job.kind !== 'render' || !existsSync(path)) return c.json({ error: 'Vidéo introuvable.' }, 404);
      return c.body(readFileSync(path), 200, { 'Content-Type': 'video/mp4' });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  // Régénération synchrone d'une seule scène, sans job worker (le worker n'a pas de mode régénération).
  api.post('/jobs/:id/scenes/:sceneId/regenerate', async (c) => {
    try {
      const job = jobOf(c);
      const storyboard = readStoryboard(job.id);
      if (!storyboard) return c.json({ error: 'Aucun storyboard à modifier.' }, 409);
      if (storyboard.status === 'validated') return c.json({ error: 'Storyboard validé : modification refusée.' }, 409);
      const body = await readJson(c);
      const instruction = typeof body?.instruction === 'string' ? body.instruction.trim() : '';
      if (instruction === '' || instruction.length > MAX_INSTRUCTION_CHARS)
        return c.json({ error: `Instruction requise (${MAX_INSTRUCTION_CHARS} caractères maximum).` }, 400);
      const sceneId = c.req.param('sceneId');
      if (!storyboard.scenes.some((s) => s.id === sceneId)) return c.json({ error: 'Scène introuvable.' }, 400);
      const prompt = buildSceneRegeneratePrompt({ storyboard, sceneId, instruction });
      let reply;
      try {
        reply = await regenerateScene({ token: c.get('user').token, prompt, jobDir: job.dir });
      } catch {
        return c.json({ error: 'Régénération impossible.' }, 502);
      }
      let scene;
      try {
        scene = extractJson(reply);
      } catch {
        return c.json({ error: 'Réponse du modèle illisible.' }, 400);
      }
      const next = applyEdit(storyboard, { type: 'update', id: sceneId, patch: { ...scene, id: sceneId } });
      writeDraft(job.id, next);
      return c.json({ storyboard: readStoryboard(job.id) });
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
  console.log(`SparkGen API : http://localhost:${port}/api/sparkgen`);
}
