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
import { activeJobId, cancelJob, createJob, endJob, getJob, isActiveJob, readRequest, readStoryboard, reopenJob, restoreJob } from './jobs.mjs';
import { STORYBOARD_LIMITS, isZone, sameLabels, validateStoryboard } from './storyboard.mjs';
import { buildImproveScriptPrompt, buildRefineScenePrompt, buildThemeImportPrompt, parseRefinedScene, parseThemeImportReply } from './prompts.mjs';
import { createSdkAsk, writeAtomic } from './worker.mjs';
import { killTree, startWorker as defaultStartWorker } from './runner.mjs';
import { averagesOf, buildRecord, byLogin, createUsageStore, summarizeUsage, toCsv, totalsOf } from './usage.mjs';
import { appendUsage, frameCount, isFrozen, measureZones, readBrag, readHyperframes, readInteractive, readRaea, readUsageEvents, readVideo, videoFile, writeBrag, writeHyperframes, writeInteractive, writeRaea, writeVideo } from './video.mjs';
import { INTERACTIVE_ENGINES, interactiveZipPath, planStory } from './interactive.mjs';
import { BRAG_MP4 } from './brag.mjs';
import { HF_MP4 } from './hyperframes.mjs';
import { RAEA_MP4 } from './raea.mjs';
import { SessionError, TITLE_MAX, createSessions, defaultTitle } from './sessions.mjs';
import { ETAPES_PILOTABLES, etapeMax, readProgression, resolveEtape, writeProgression } from './etape.mjs';
import { METEO_EXAMPLE, EMBRANCHEMENTS_EXAMPLE } from './examples.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const WEB_DIST = fileURLToPath(new URL('../web/dist', import.meta.url));

const MAX_BODY_BYTES = 100_000;
// Import de thème : jusqu'à IMPORT_IMAGES_MAX images, déjà réduites côté navigateur (base64 inclus).
const IMPORT_BODY_BYTES = 13_000_000;
const IMPORT_IMAGES_MAX = 6;
const IMPORT_IMAGE_BYTES = 1_500_000;
const IMPORT_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const THEME_COLORS_MAX = 6;
// Maquettes en parallèle (MOCKUP_CONCURRENCY) : le délai couvre le plan puis jusqu'à 12 maquettes, large marge.
const WORKER_TIMEOUT_MS = 20 * 60_000;
// Capture image par image : une vidéo de 6 minutes compte près de 9 000 images.
const RENDER_TIMEOUT_MS = 60 * 60_000;
// Un storyboard interactif rend plusieurs segments dans le même worker.
const INTERACTIVE_TIMEOUT_MS = 4 * RENDER_TIMEOUT_MS;
// HyperFrames compose la vidéo en agent (HTML, vérification, rendu) : plus long qu'un rendu direct.
const HYPERFRAMES_TIMEOUT_MS = 30 * 60_000;
const FROZEN_ERROR = 'Storyboard figé : la vidéo a été lancée.';

// Un choix garde sa zone si son libellé ne change pas (affinage, changement de cible) ; une zone envoyée explicitement prime.
function keepZones(choix, previous = []) {
  if (!Array.isArray(choix)) return choix;
  return choix.map((c, i) => {
    const before = previous[i];
    if (c === null || typeof c !== 'object' || c.zone !== undefined || !before?.zone || before.libelle !== c.libelle) return c;
    return { ...c, zone: before.zone };
  });
}
const THEME_PENDING_ERROR = 'Design à valider avant de générer les maquettes.';
const EVENT_LIMIT = 20;
// HyperFrames produit un journal d'appels d'outils : on garde davantage de lignes que pour la génération.
const HYPERFRAMES_EVENT_LIMIT = 200;
// Messages d'erreur des modules existants qui signalent un conflit d'état (409).
const CONFLICT = /déjà en cours/;
const JOB_ERRORS = { 'Identifiant de job invalide.': 400, 'Job introuvable.': 404, 'Scène introuvable.': 404 };

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clip = (v) => (typeof v === 'string' ? v.slice(0, 500) : undefined);

// Seuls ces champs sortent via l'API : pas de journal brut du worker.
function sanitizeEvent(event) {
  if (event?.type === 'error') return { type: 'error', message: clip(event.message) };
  if (event?.type === 'log' || event?.type === 'warning') return { type: event.type, text: clip(event.text) };
  if (event?.type === 'step') return { type: 'step', id: clip(event.id) };
  if (event?.type === 'phase') return { type: 'phase', id: Number(event.id) || 0 };
  if (event?.type === 'done') return { type: 'done' };
  return null;
}

// Répond { error } avec le statut adapté au message : erreurs de job, conflits, sinon le statut par défaut.
// Nombre de segments qu'un storyboard interactif produirait, ou null si le graphe est invalide.
function plannedSegments(storyboard) {
  try {
    return planStory({ scenes: storyboard?.scenes ?? [], sorties: storyboard?.sorties ?? [] }).segments.length;
  } catch {
    return null;
  }
}

// Sorties et scènes qui pointent vers `id` (suivant, cible de choix). Sert à bloquer une suppression qui casserait le graphe.
function referencesTo(storyboard, id) {
  const refs = [];
  for (const s of storyboard.scenes ?? []) {
    if (s.suivant === id || (s.choix ?? []).some((c) => c.cible === id)) refs.push(s.titre || s.id);
  }
  for (const o of storyboard.sorties ?? []) if (o.suivant === id) refs.push(o.titre || o.id);
  return refs;
}

// Répond { error } avec le statut adapté au message : erreurs de job, conflits, sinon le statut par défaut.
function fail(c, err, fallback = 500) {
  const message = err instanceof Error ? err.message : '';
  if (err instanceof SessionError) return c.json({ error: message }, err.status);
  if (JOB_ERRORS[message]) return c.json({ error: message }, JOB_ERRORS[message]);
  if (CONFLICT.test(message)) return c.json({ error: message }, 409);
  if (fallback >= 500) return c.json({ error: 'Erreur interne.' }, 500);
  return c.json({ error: message }, fallback);
}

// Lit le corps JSON (objet attendu, sinon objet vide).
const readBody = (c) => c.req.json().then((v) => (isPlainObject(v) ? v : {}), () => ({}));

// Lit le script du corps JSON : texte non vide, au plus scriptMax caractères.
async function readScript(c) {
  const body = await readBody(c);
  const script = typeof body.script === 'string' ? body.script.trim() : '';
  if (script === '') return { error: 'Écrivez un script.' };
  if (script.length > STORYBOARD_LIMITS.scriptMax) return { error: `Script limité à ${STORYBOARD_LIMITS.scriptMax} caractères.` };
  return { script, sessionId: body.sessionId };
}

const stripFence = (text) => {
  const raw = String(text ?? '').trim();
  return (raw.match(/^```[a-z]*\s*([\s\S]*?)```$/i)?.[1] ?? raw).trim();
};

// Appel IA synchrone dans un dossier temporaire (le SDK y range son état), supprimé ensuite.
async function defaultImprove({ token, prompt, dir, onUsage, images = [] }) {
  mkdirSync(dir, { recursive: true });
  const work = mkdtempSync(join(dir, 'improve-'));
  const sdk = createSdkAsk({ token, jobDir: work, onUsage });
  try {
    const attachments = images.map((img, i) => {
      const ext = img.mime.split('/')[1].replace('jpeg', 'jpg');
      const displayName = `image-${i + 1}.${ext}`;
      const path = join(work, displayName);
      writeFileSync(path, img.buf);
      return { type: 'file', path, displayName };
    });
    return await sdk.ask(prompt, 'improve', attachments);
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
  historyStore = createSessions({
    url: process.env.SPARKGEN_HISTORY_URL,
    dir: process.env.SPARKGEN_HISTORY_DIR ?? join(here, '..', '.history'),
  }),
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

  // Une vidéo agent a sa propre clé (`jobId:mode`) : « Les 3 » lance trois processus sur le même job.
  const agentKey = (jobId, mode) => `${jobId}:${mode}`;

  const cancel = (jobId) => {
    if (!cancelJob(jobId)) return;
    for (const [key, child] of workers) {
      if (key !== jobId && !key.startsWith(`${jobId}:`)) continue;
      killTree(child);
      workers.delete(key);
    }
  };

  const record = (jobId, event, limit = EVENT_LIMIT) => {
    const entry = sanitizeEvent(event);
    if (!entry) return;
    const state = states.get(jobId) ?? { events: [], error: null };
    state.events = [...state.events, entry].slice(-limit);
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
    console.log(`[timing] ${jobId} · ${step} · ${(durationMs / 1000).toFixed(1)} s`);
  };

  const archive = async (record) => {
    try {
      await usageStore.archive(record);
    } catch (err) {
      console.error('[storyboard] archive de consommation impossible :', err.message);
    }
  };

  // Appel d'amélioration (script ou description) : un seul à la fois par compte, consommation archivée (kind 'improve').
  // Renvoie le texte nettoyé (vide si le modèle n'a rien répondu) ; lève une erreur si l'appel échoue.
  async function improve({ account, login, token, prompt, max, images = [] }) {
    improving.add(account);
    const events = [];
    let status = 'error';
    const started = Date.now();
    try {
      const reply = await improveScript({
        token,
        prompt,
        images,
        dir: jobsDir,
        onUsage: (u) => {
          events.push(u);
          console.log(`[storyboard] ${u.step} · ${u.model ?? '?'} · ${u.inputTokens ?? '?'} entrée · ${u.outputTokens ?? '?'} sortie · ${u.totalNanoAiu ?? '?'} nano-AIU`);
        },
      });
      const text = stripFence(reply).slice(0, max);
      if (text !== '') status = 'done';
      return text;
    } finally {
      improving.delete(account);
      // Durée seulement pour un résultat utilisable, comme les autres temps.
      const durationMs = status === 'done' ? Date.now() - started : null;
      await archive(buildRecord({ id: randomUUID(), account, login, kind: 'improve', status, events, durationMs }));
    }
  }

  // Lance le worker d'un job (mode storyboard ou scene) et archive sa consommation à la fin.
  // Si le lancement échoue, l'appelant termine le job.
  function launch({ mode, kind, job, account, login, token, scenes }) {
    const startedAt = Date.now();
    const worker = startWorker({
      mode,
      jobId: job.id,
      jobDir: job.dir,
      token,
      timeoutMs: WORKER_TIMEOUT_MS,
      onEvent: (e) => {
        if (e?.type === 'usage') {
          addUsage(job.id, e);
          appendUsage(job.dir, e);
        } else if (e?.type === 'timing') addTiming(job.id, e);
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
        const durationMs = status === 'done' ? Date.now() - startedAt : null;
        archive(buildRecord({ id: randomUUID(), account, login, kind, status, scenes: scenes(), events, durationMs, timings }));
        // Historique : le job terminé (même annulé) reste consultable, avec son script et sa maquette.
        historyStore
          .archive(account, {
            id: job.id,
            status,
            script: readRequest(job.id)?.script ?? '',
            storyboard: readStoryboard(job.id),
            createdAt: new Date(startedAt).toISOString(),
            endedAt: new Date().toISOString(),
            etape: etapeMax({ status, storyboard: readStoryboard(job.id), frozen: false }),
          })
          .catch((err) => console.error('[storyboard] historique impossible :', err.message));
      },
    });
    if (worker?.child) workers.set(job.id, worker.child);
  }

  // Rendu vidéo : le job de génération reste « done » (settleJob: false) ; l'état du rendu vit dans video.json.
  function launchRender({ job, account, login, token }) {
    const startedAt = Date.now();
    setEtape(job, 'video');
    const worker = startWorker({
      mode: 'render',
      jobId: job.id,
      jobDir: job.dir,
      token,
      timeoutMs: RENDER_TIMEOUT_MS,
      settleJob: false,
      onEvent: (e) => {
        if (e?.type === 'timing') addTiming(job.id, e);
        else record(job.id, e);
      },
      onEnd: (ok) => {
        workers.delete(job.id);
        // Un worker tué (délai, arrêt du serveur) ne laisse pas le rendu bloqué en « rendering ».
        const video = readVideo(job.dir);
        if (video?.status === 'rendering') writeVideo(job.dir, { ...video, status: 'error', error: 'Rendu interrompu.' });
        const scenes = readStoryboard(job.id)?.scenes?.length ?? 0;
        const timings = timingEvents.get(job.id) ?? {};
        timingEvents.delete(job.id);
        archive(buildRecord({ id: randomUUID(), account, login, kind: 'video', status: ok ? 'done' : 'error', scenes, events: [], durationMs: ok ? Date.now() - startedAt : null, timings }));
      },
    });
    if (worker?.child) workers.set(job.id, worker.child);
  }
  function launchInteractive({ job, account, login, token, engine = 'hyperframes' }) {
    const key = agentKey(job.id, `interactive-${engine}`);
    const startedAt = Date.now();
    // Journal propre à ce moteur : « Les 3 » lance trois processus sur le même job.
    states.set(key, { events: [], error: null });
    const worker = startWorker({
      mode: 'interactive',
      engine,
      jobId: job.id,
      jobDir: job.dir,
      token,
      timeoutMs: INTERACTIVE_TIMEOUT_MS,
      settleJob: false,
      onEvent: (e) => {
        if (e?.type === 'timing') addTiming(key, e);
        else if (e?.type === 'usage') {
          addUsage(key, e);
          appendUsage(job.dir, e);
        } else record(key, e);
      },
      onEnd: (ok) => {
        workers.delete(key);
        const state = readInteractive(job.dir, engine);
        if (state?.status === 'rendering') writeInteractive(job.dir, { ...state, status: 'error', error: 'Génération interrompue.' }, engine);
        const scenes = readStoryboard(job.id)?.scenes?.length ?? 0;
        const timings = timingEvents.get(key) ?? {};
        timingEvents.delete(key);
        const events = usageEvents.get(key) ?? [];
        usageEvents.delete(key);
        archive(buildRecord({ id: randomUUID(), account, login, kind: 'interactive', status: ok ? 'done' : 'error', scenes, events, durationMs: ok ? Date.now() - startedAt : null, timings }));
      },
    });
    if (worker?.child) workers.set(key, worker.child);
  }
  function ownJob(c) {
    const job = getJob(c.req.param('id'));
    if (job.account !== c.get('user').account) throw new Error('Job introuvable.');
    return job;
  }

  // Vidéos montées par une session agent (HyperFrames, Brag) : même lancement, même journal, même archivage.
  // Le coût est archivé à part (kind = mode) et n'entre pas dans le coût de génération.
  const AGENT_VIDEOS = {
    hyperframes: { label: 'HyperFrames', read: readHyperframes, write: writeHyperframes, mp4: HF_MP4 },
    brag: { label: 'Brag', read: readBrag, write: writeBrag, mp4: BRAG_MP4 },
    raea: { label: 'Raea', read: readRaea, write: writeRaea, mp4: RAEA_MP4 },
  };

  function launchAgentVideo(mode, { job, account, login, token }) {
    const { label, read, write } = AGENT_VIDEOS[mode];
    const key = agentKey(job.id, mode);
    const startedAt = Date.now();
    // Journal propre à cette exécution : les lignes de la génération précédente ne se mêlent pas.
    states.set(key, { events: [], error: null });
    const worker = startWorker({
      mode,
      jobId: job.id,
      jobDir: job.dir,
      token,
      timeoutMs: HYPERFRAMES_TIMEOUT_MS,
      settleJob: false,
      onEvent: (e) => {
        if (e?.type === 'timing') addTiming(key, e);
        else if (e?.type === 'usage') {
          addUsage(job.id, e);
          appendUsage(job.dir, e);
        } else record(key, e, HYPERFRAMES_EVENT_LIMIT);
      },
      onEnd: (ok) => {
        workers.delete(key);
        const state = read(job.dir);
        if (state?.status === 'rendering') write(job.dir, { ...state, status: 'error', error: `${label} interrompu.` });
        const events = usageEvents.get(job.id) ?? [];
        usageEvents.delete(job.id);
        const scenes = readStoryboard(job.id)?.scenes?.length ?? 0;
        const timings = timingEvents.get(key) ?? {};
        timingEvents.delete(key);
        archive(buildRecord({ id: randomUUID(), account, login, kind: mode, status: ok ? 'done' : 'error', scenes, events, durationMs: ok ? Date.now() - startedAt : null, timings }));
      },
    });
    if (worker?.child) workers.set(key, worker.child);
  }

  // Job du compte courant et storyboard, avec l'index de la scène demandée.
  function ownScene(c) {
    const job = ownJob(c);
    const storyboard = readStoryboard(job.id);
    const index = storyboard?.scenes?.findIndex((s) => s.id === c.req.param('sceneId')) ?? -1;
    if (index < 0) throw new Error('Scène introuvable.');
    return { job, storyboard, index };
  }

  // La connexion GitHub est faite par l'app `sparks` ; ici on ne lit que le cookie de session partagé.
  app.use('/api/*', requireSession);

  const tooLarge = (c) => c.json({ error: 'Requête trop volumineuse.' }, 413);
  const limitJson = bodyLimit({ maxSize: MAX_BODY_BYTES, onError: tooLarge });
  const limitImport = bodyLimit({ maxSize: IMPORT_BODY_BYTES, onError: tooLarge });
  api.use('*', (c, next) => (c.req.path.endsWith('/theme/import') ? limitImport(c, next) : limitJson(c, next)));

  api.post('/script/improve', async (c) => {
    const { script, error } = await readScript(c);
    if (error) return c.json({ error }, 400);
    const { account, login, token } = c.get('user');
    if (improving.has(account)) return c.json({ error: 'Amélioration déjà en cours.' }, 409);
    let improved;
    try {
      improved = await improve({ account, login, token, prompt: buildImproveScriptPrompt({ script }), max: STORYBOARD_LIMITS.scriptMax });
    } catch {
      return c.json({ error: 'Amélioration impossible.' }, 502);
    }
    if (improved === '') return c.json({ error: 'Réponse du modèle vide.' }, 502);
    return c.json({ script: improved });
  });

  api.post('/storyboards', async (c) => {
    const { script, sessionId, error } = await readScript(c);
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
      // Si le lancement échoue, le job est terminé en erreur pour ne pas bloquer le compte.
      launch({ mode: 'storyboard', kind: 'storyboard', job, account, login, token, scenes: () => readStoryboard(job.id)?.scenes?.length ?? 0 });
    } catch (err) {
      endJob(job.id, 'error');
      return fail(c, err);
    }
    // Le script est désormais dans le job : son brouillon ne doit plus apparaître dans l'historique.
    if (typeof sessionId === 'string') {
      try {
        await historyStore.removeDraft(account, sessionId);
      } catch {
        // Identifiant de session invalide : aucun brouillon à retirer.
      }
    }
    return c.json({ id: job.id }, 202);
  });

  // Exemples préconstruits : un job terminé avec un storyboard de référence, sans appel au modèle.
  const createExampleJob = (example) => async (c) => {
    const { account, login } = c.get('user');
    const running = activeJobId(account);
    if (running) cancel(running);
    let job;
    try {
      job = createJob({ account, dir: jobsDir });
    } catch (err) {
      return fail(c, err);
    }
    const startedAt = new Date().toISOString();
    const storyboard = structuredClone(example);
    writeFileSync(join(job.dir, 'request.json'), JSON.stringify({ script: storyboard.script }));
    writeAtomic(join(job.dir, 'storyboard.json'), JSON.stringify(storyboard, null, 2));
    endJob(job.id, 'done');
    await historyStore
      .archive(account, { id: job.id, status: 'done', script: storyboard.script, storyboard, createdAt: startedAt, endedAt: new Date().toISOString(), etape: etapeMax({ status: 'done', storyboard, frozen: false }) })
      .catch((err) => console.error('[storyboard] historique impossible :', err.message));
    return c.json({ id: job.id }, 202);
  };
  api.post('/storyboards/example', createExampleJob(METEO_EXAMPLE));
  api.post('/storyboards/example/embranchements', createExampleJob(EMBRANCHEMENTS_EXAMPLE));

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

  // Édition d'une scène (description, durée, palette, liens). Autorisée pendant une génération : le worker n'écrit que `html`
  // et relit le storyboard sur disque avant chaque écriture, donc les modifications sont conservées.
  api.patch('/jobs/:id/scenes/:sceneId', async (c) => {
    try {
      const { job, index } = ownScene(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      const body = await readBody(c);
      // Relecture après le await : le worker peut avoir écrit des maquettes entre-temps.
      const storyboard = readStoryboard(job.id);
      if (!storyboard?.scenes?.[index]) return c.json({ error: 'Scène introuvable.' }, 404);
      const scene = { ...storyboard.scenes[index] };
      if (body.description !== undefined) {
        const description = typeof body.description === 'string' ? body.description.trim() : '';
        if (description === '') return c.json({ error: 'Description vide.' }, 400);
        if (description.length > STORYBOARD_LIMITS.descriptionMax)
          return c.json({ error: `Description limitée à ${STORYBOARD_LIMITS.descriptionMax} caractères.` }, 400);
        scene.description = description;
      }
      if (body.duree !== undefined) scene.duree = body.duree;
      if (body.palette !== undefined) scene.palette = body.palette;
      if (body.type !== undefined) {
        scene.type = body.type;
        if (body.type !== 'interactive') delete scene.choix;
      }
      if (body.choix !== undefined) scene.choix = keepZones(body.choix, storyboard.scenes[index].choix);
      if (body.position !== undefined) scene.position = body.position;
      // '' rétablit le comportement par défaut (scène suivante dans la liste).
      if (body.suivant === '') delete scene.suivant;
      else if (body.suivant !== undefined) scene.suivant = body.suivant;
      if (scene.type !== 'interactive' && scene.choix === undefined) delete scene.type;
      const next = { ...storyboard, scenes: storyboard.scenes.map((s, i) => (i === index ? scene : s)) };
      const checked = validateStoryboard(next);
      if (!checked.ok) return c.json({ error: checked.errors.slice(0, 5).join(' ') }, 400);
      await saveStoryboard(job, next);
      return c.json({ scene });
    } catch (err) {
      return fail(c, err);
    }
  });

  // Thème (couleurs, ambiance, design). Autorisé pendant une génération : le worker ne réécrit que les maquettes.
  // `design: null` retire le design ; sans lui le design reste tel quel.
  api.patch('/jobs/:id/theme', async (c) => {
    try {
      const job = ownJob(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      const body = await readBody(c);
      const storyboard = readStoryboard(job.id);
      if (!storyboard?.theme) return c.json({ error: 'Storyboard introuvable.' }, 404);
      const theme = { ...storyboard.theme };
      if (body.nom !== undefined) theme.nom = body.nom;
      if (body.ambiance !== undefined) theme.ambiance = body.ambiance;
      if (body.couleurs !== undefined) {
        const valid = Array.isArray(body.couleurs) && body.couleurs.length >= 1 && body.couleurs.length <= THEME_COLORS_MAX
          && body.couleurs.every((k) => typeof k === 'string' && HEX_COLOR.test(k));
        if (!valid) return c.json({ error: `Couleurs : de 1 à ${THEME_COLORS_MAX} codes hexadécimaux (#rrggbb).` }, 400);
        theme.couleurs = body.couleurs;
      }
      if (body.design === null) delete theme.design;
      else if (body.design !== undefined) theme.design = body.design;
      const next = { ...storyboard, theme };
      const checked = validateStoryboard(next);
      if (!checked.ok) return c.json({ error: checked.errors.slice(0, 5).join(' ') }, 400);
      await saveStoryboard(job, next);
      return c.json({ theme });
    } catch (err) {
      return fail(c, err);
    }
  });

  // Valide le design : débloque la génération des maquettes depuis la timeline.
  api.post('/jobs/:id/theme/validate', async (c) => {
    try {
      const job = ownJob(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      const storyboard = readStoryboard(job.id);
      if (!storyboard?.theme) return c.json({ error: 'Storyboard introuvable.' }, 404);
      await saveStoryboard(job, { ...storyboard, themeValidated: true });
      await setEtape(job, 'timeline');
      return c.json({ themeValidated: true });
    } catch (err) {
      return fail(c, err);
    }
  });

  // Analyse d'images (captures, diapositives, PDF ou PPTX rendus côté navigateur) pour proposer couleurs et design.
  // Ne modifie rien : la proposition est enregistrée par PATCH après confirmation de l'utilisateur.
  api.post('/jobs/:id/theme/import', async (c) => {
    try {
      ownJob(c);
      const { account, login, token } = c.get('user');
      if (improving.has(account)) return c.json({ error: 'Amélioration déjà en cours.' }, 409);
      const body = await readBody(c);
      if (!Array.isArray(body.images) || body.images.length === 0) return c.json({ error: 'Aucune image à analyser.' }, 400);
      if (body.images.length > IMPORT_IMAGES_MAX) return c.json({ error: `${IMPORT_IMAGES_MAX} images au plus.` }, 400);
      const images = [];
      for (const img of body.images) {
        if (!isPlainObject(img) || !IMPORT_MIMES.has(img.mime) || typeof img.data !== 'string') {
          return c.json({ error: 'Image invalide (PNG, JPEG ou WebP).' }, 400);
        }
        const buf = Buffer.from(img.data, 'base64');
        if (buf.length === 0 || buf.length > IMPORT_IMAGE_BYTES) return c.json({ error: 'Image trop volumineuse.' }, 400);
        images.push({ mime: img.mime, buf });
      }
      const hints = Array.isArray(body.hints) ? body.hints.filter((h) => typeof h === 'string' && HEX_COLOR.test(h)).slice(0, THEME_COLORS_MAX * 2) : [];
      let reply;
      try {
        reply = await improve({ account, login, token, prompt: buildThemeImportPrompt({ hints }), max: 4000, images });
      } catch {
        return c.json({ error: 'Analyse impossible.' }, 502);
      }
      const parsed = parseThemeImportReply(reply);
      if (!parsed.ok) return c.json({ error: 'Réponse du modèle illisible.' }, 502);
      return c.json({ proposal: parsed.proposal });
    } catch (err) {
      return fail(c, err);
    }
  });

  // Remplace la liste des fins (sorties). Une sortie sans `suivant` termine l'histoire. Autorisé pendant une génération (structure seulement).
  api.put('/jobs/:id/sorties', async (c) => {
    try {
      const job = ownJob(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      const body = await readBody(c);
      if (!Array.isArray(body.sorties)) return c.json({ error: 'Liste des fins invalide.' }, 400);
      // Relecture après le await (le worker peut avoir écrit des maquettes entre-temps).
      const storyboard = readStoryboard(job.id);
      if (!Array.isArray(storyboard?.scenes)) throw new Error('Storyboard introuvable.');
      const next = { ...storyboard, sorties: body.sorties };
      const checked = validateStoryboard(next);
      if (!checked.ok) return c.json({ error: checked.errors.slice(0, 5).join(' ') }, 400);
      await saveStoryboard(job, next);
      return c.json({ sorties: next.sorties });
    } catch (err) {
      return fail(c, err);
    }
  });

  // Insère une scène libre (sans entrée ni sortie) à la position `index` (1 à n, n = en fin de liste). Pendant une génération, le worker produit sa maquette ensuite.
  api.post('/jobs/:id/scenes', async (c) => {
    try {
      const job = ownJob(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      const storyboard = readStoryboard(job.id);
      if (!Array.isArray(storyboard?.scenes)) throw new Error('Storyboard introuvable.');
      const body = await readBody(c);
      if (!Number.isInteger(body.index) || body.index < 1 || body.index > storyboard.scenes.length)
        return c.json({ error: 'Position de la scène invalide.' }, 400);
      const scene = {
        id: `s${randomUUID().slice(0, 8)}`,
        titre: 'Nouvelle scène',
        description: "Décrivez ce qu'on voit à l'écran.",
        animation: 'Apparition en fondu, puis mise en avant du texte.',
        duree: 5,
        suivant: null,
      };
      const scenes = [...storyboard.scenes];
      const prev = scenes[body.index - 1];
      // La scène précédente garde son enchaînement : une cible implicite (scène suivante dans la liste) est figée sur la scène d'après l'insertion.
      if (prev.type !== 'interactive' && prev.suivant === undefined) {
        scenes[body.index - 1] = { ...prev, suivant: scenes[body.index]?.id ?? null };
      }
      scenes.splice(body.index, 0, scene);
      const next = { ...storyboard, scenes };
      const checked = validateStoryboard(next);
      if (!checked.ok) return c.json({ error: checked.errors.slice(0, 5).join(' ') }, 400);
      await saveStoryboard(job, next);
      return c.json({ scene }, 201);
    } catch (err) {
      return fail(c, err);
    }
  });

  // Supprime une scène, même pendant une génération (le worker ignore les scènes disparues). Refusée pour la dernière scène.
  api.delete('/jobs/:id/scenes/:sceneId', async (c) => {
    try {
      const { job, storyboard, index } = ownScene(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      if (storyboard.scenes.length <= 1) return c.json({ error: 'Une maquette doit garder au moins une scène.' }, 400);
      const referrers = referencesTo(storyboard, storyboard.scenes[index].id);
      if (referrers.length) return c.json({ error: `Scène ciblée par : ${referrers.join(', ')}. Modifiez-les avant de la supprimer.` }, 409);
      const next = { ...storyboard, scenes: storyboard.scenes.filter((_, i) => i !== index) };
      await saveStoryboard(job, next);
      return c.json({ scenes: next.scenes });
    } catch (err) {
      return fail(c, err);
    }
  });

  // Réordonne les scènes : `ids` doit contenir exactement les ids actuels, dans le nouvel ordre.
  api.put('/jobs/:id/scenes/order', async (c) => {
    try {
      const job = ownJob(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      const storyboard = readStoryboard(job.id);
      if (!Array.isArray(storyboard?.scenes)) throw new Error('Storyboard introuvable.');
      const body = await readBody(c);
      const ids = Array.isArray(body.ids) ? body.ids : [];
      const known = new Set(storyboard.scenes.map((s) => s.id));
      if (ids.length !== known.size || new Set(ids).size !== ids.length || !ids.every((id) => known.has(id)))
        return c.json({ error: 'Ordre des scènes invalide.' }, 400);
      const byId = new Map(storyboard.scenes.map((s) => [s.id, s]));
      const next = { ...storyboard, scenes: ids.map((id) => byId.get(id)) };
      await saveStoryboard(job, next);
      return c.json({ scenes: next.scenes });
    } catch (err) {
      return fail(c, err);
    }
  });

  // Régénère toutes les maquettes (après un changement de thème). Les maquettes existantes restent jusqu'à remplacement.
  api.post('/jobs/:id/mockups/regenerate', (c) => {
    const { account, login, token } = c.get('user');
    try {
      const job = ownJob(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      const storyboard = readStoryboard(job.id);
      if (!storyboard?.scenes?.length) return c.json({ error: 'Storyboard introuvable.' }, 404);
      if (storyboard.themeValidated === false) return c.json({ error: THEME_PENDING_ERROR }, 409);
      const reopened = reopenJob(job.id);
      try {
        states.delete(job.id);
        launch({ mode: 'mockups', kind: 'maquette', job, account, login, token, scenes: () => storyboard.scenes.length });
      } catch (err) {
        endJob(job.id, 'error');
        throw err;
      }
      return c.json({ status: reopened.status }, 202);
    } catch (err) {
      return fail(c, err);
    }
  });

  // Régénère seulement la maquette HTML d'une scène : le job terminé est remis en file, les autres scènes sont conservées.
  api.post('/jobs/:id/scenes/:sceneId/regenerate', (c) => {
    const { account, login, token } = c.get('user');
    try {
      const { job, storyboard, index } = ownScene(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      if (storyboard.themeValidated === false) return c.json({ error: THEME_PENDING_ERROR }, 409);
      const reopened = reopenJob(job.id);
      try {
        writeFileSync(join(job.dir, 'scene.json'), JSON.stringify({ sceneId: storyboard.scenes[index].id }));
        states.delete(job.id);
        launch({ mode: 'scene', kind: 'maquette', job, account, login, token, scenes: () => 1 });
      } catch (err) {
        endJob(job.id, 'error');
        throw err;
      }
      return c.json({ status: reopened.status }, 202);
    } catch (err) {
      return fail(c, err);
    }
  });

  // Détection des boutons d'une scène interactive, à la demande. Sans boutons trouvés, renvoie `detected: false` (200) :
  // les zones déjà posées sont conservées et l'utilisateur les placera en mode édition.
  api.post('/jobs/:id/scenes/:sceneId/detect', async (c) => {
    try {
      const { job, index } = ownScene(c);
      if (isFrozen(job.dir)) return c.json({ error: FROZEN_ERROR }, 409);
      const before = readStoryboard(job.id)?.scenes?.[index];
      if (before?.type !== 'interactive') return c.json({ error: 'La détection ne concerne que les scènes interactives.' }, 400);
      if (!before.html) return c.json({ error: 'Pas encore de maquette à analyser.' }, 409);
      const labels = before.choix.map((choix) => choix.libelle);
      // Une erreur de navigateur n'est pas une erreur de l'API : elle se traduit par « non détecté ».
      const found = await measureZones({ scenes: [before], labels }).catch(() => null);

      // Relecture après le await : la scène peut avoir été modifiée pendant la détection.
      const storyboard = readStoryboard(job.id);
      const current = storyboard?.scenes?.[index];
      if (!current || current.id !== before.id) return c.json({ error: 'Scène introuvable.' }, 404);
      if (current.html !== before.html || !sameLabels(current.choix, labels))
        return c.json({ error: 'La scène a changé pendant la détection : relancez-la.' }, 409);
      if (!Array.isArray(found) || found.length !== labels.length || !found.every(isZone)) return c.json({ detected: false, scene: current });

      const scene = { ...current, choix: current.choix.map((choix, i) => ({ ...choix, zone: found[i] })) };
      const next = { ...storyboard, scenes: storyboard.scenes.map((s, i) => (i === index ? scene : s)) };
      const checked = validateStoryboard(next);
      if (!checked.ok) return c.json({ error: checked.errors.slice(0, 5).join(' ') }, 400);
      await saveStoryboard(job, next);
      return c.json({ detected: true, scene });
    } catch (err) {
      return fail(c, err);
    }
  });

  // Lance le rendu vidéo. Le lancement fige le storyboard : video.json en marque la présence.
  api.post('/jobs/:id/video', (c) => {
    const { account, login, token } = c.get('user');
    try {
      const job = ownJob(c);
      if (getJob(job.id).status !== 'done') return c.json({ error: 'La génération du storyboard doit être terminée.' }, 409);
      const storyboard = readStoryboard(job.id);
      if (!Array.isArray(storyboard?.scenes) || storyboard.scenes.length === 0) throw new Error('Storyboard introuvable.');
      if (storyboard.scenes.some((s) => !s.html)) return c.json({ error: 'Toutes les maquettes doivent être prêtes avant la vidéo.' }, 409);
      const current = readVideo(job.dir);
      if (current?.status === 'done') return c.json({ error: 'Vidéo déjà générée.' }, 409);
      if (current?.status === 'rendering' && workers.has(job.id)) return c.json({ error: 'Rendu déjà en cours.' }, 409);
      const frames = storyboard.scenes.reduce((n, s) => n + frameCount(s.duree), 0);
      writeVideo(job.dir, { status: 'rendering', startedAt: new Date().toISOString(), frame: 0, frames });
      launchRender({ job, account, login, token });
      return c.json({ status: 'rendering' }, 202);
    } catch (err) {
      return fail(c, err);
    }
  });

  // État du rendu et coût de la génération (appels de modèle du job : storyboard et maquettes, sans HyperFrames).
  api.get('/jobs/:id/video', (c) => {
    try {
      const job = ownJob(c);
      return c.json({
        video: readVideo(job.dir),
        usage: summarizeUsage(readUsageEvents(job.dir).filter((e) => !Object.hasOwn(AGENT_VIDEOS, e.step) && !String(e.step ?? '').startsWith('interactive-'))),
      });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  api.get('/jobs/:id/video/file', (c) => {
    try {
      const job = ownJob(c);
      if (readVideo(job.dir)?.status !== 'done') return c.json({ error: 'Vidéo indisponible.' }, 404);
      return c.body(readFileSync(videoFile(job.dir)), 200, {
        'Content-Type': 'video/mp4',
        'Content-Disposition': `attachment; filename="storyboard-${job.id.slice(0, 8)}.mp4"`,
      });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  // Lance une vidéo montée par agent (HyperFrames ou Brag) à partir des scènes. Même garde-fous que le rendu ; le storyboard est figé au lancement.
  for (const mode of Object.keys(AGENT_VIDEOS)) {
    const { label, read, write, mp4 } = AGENT_VIDEOS[mode];

    api.post(`/jobs/:id/${mode}`, (c) => {
      const { account, login, token } = c.get('user');
      try {
        const job = ownJob(c);
        if (getJob(job.id).status !== 'done') return c.json({ error: 'La génération du storyboard doit être terminée.' }, 409);
        const storyboard = readStoryboard(job.id);
        if (!Array.isArray(storyboard?.scenes) || storyboard.scenes.length === 0) throw new Error('Storyboard introuvable.');
        if (storyboard.scenes.some((s) => !s.html)) return c.json({ error: 'Toutes les maquettes doivent être prêtes avant la vidéo.' }, 409);
        const current = read(job.dir);
        if (current?.status === 'done') return c.json({ error: `Vidéo ${label} déjà générée.` }, 409);
        if (current?.status === 'rendering' && workers.has(agentKey(job.id, mode))) return c.json({ error: `${label} déjà en cours.` }, 409);
        write(job.dir, { status: 'rendering', startedAt: new Date().toISOString() });
        launchAgentVideo(mode, { job, account, login, token });
        return c.json({ status: 'rendering' }, 202);
      } catch (err) {
        return fail(c, err);
      }
    });

    // État, journal et coût des appels de la vidéo.
    api.get(`/jobs/:id/${mode}`, (c) => {
      try {
        const job = ownJob(c);
        return c.json({
          [mode]: read(job.dir),
          events: states.get(agentKey(job.id, mode))?.events ?? [],
          usage: summarizeUsage(readUsageEvents(job.dir).filter((e) => e.step === mode)),
        });
      } catch (err) {
        return fail(c, err, 400);
      }
    });

    api.get(`/jobs/:id/${mode}/file`, (c) => {
      try {
        const job = ownJob(c);
        if (read(job.dir)?.status !== 'done') return c.json({ error: `Vidéo ${label} indisponible.` }, 404);
        return c.body(readFileSync(join(job.dir, mp4)), 200, {
          'Content-Type': 'video/mp4',
          'Content-Disposition': `attachment; filename="storyboard-${mode}-${job.id.slice(0, 8)}.mp4"`,
        });
      } catch (err) {
        return fail(c, err, 400);
      }
    });
  }
  // Lance le storyboard interactif d'un moteur (?engine=hyperframes|brag|raea, défaut hyperframes) : un MP4 par segment, puis lecteur HTML et zip.
  // Le plan est vérifié avant le lancement. Chaque moteur a son état et son zip ; « Les 3 » envoie trois requêtes.
  api.post('/jobs/:id/interactive', (c) => {
    const { account, login, token } = c.get('user');
    try {
      const engine = c.req.query('engine') ?? 'hyperframes';
      if (!INTERACTIVE_ENGINES.includes(engine)) return c.json({ error: `Moteur inconnu : ${engine}.` }, 400);
      const job = ownJob(c);
      if (getJob(job.id).status !== 'done') return c.json({ error: 'La génération du storyboard doit être terminée.' }, 409);
      const storyboard = readStoryboard(job.id);
      if (!Array.isArray(storyboard?.scenes) || storyboard.scenes.length === 0) throw new Error('Storyboard introuvable.');
      if (storyboard.scenes.some((s) => !s.html)) return c.json({ error: 'Toutes les maquettes doivent être prêtes avant le storyboard interactif.' }, 409);
      let segments;
      try {
        segments = planStory({ scenes: storyboard.scenes, sorties: storyboard.sorties ?? [] }).segments.length;
      } catch (err) {
        return c.json({ error: err.message }, 400);
      }
      const { label } = AGENT_VIDEOS[engine];
      const current = readInteractive(job.dir, engine);
      if (current?.status === 'done') return c.json({ error: `Storyboard interactif ${label} déjà généré.` }, 409);
      if (current?.status === 'rendering' && workers.has(agentKey(job.id, `interactive-${engine}`))) return c.json({ error: `Storyboard interactif ${label} déjà en cours.` }, 409);
      writeInteractive(job.dir, { status: 'rendering', startedAt: new Date().toISOString(), segment: 0, segments }, engine);
      launchInteractive({ job, account, login, token, engine });
      return c.json({ status: 'rendering', segments, engine }, 202);
    } catch (err) {
      return fail(c, err);
    }
  });

  api.get('/jobs/:id/interactive', (c) => {
    try {
      const engine = c.req.query('engine') ?? 'hyperframes';
      if (!INTERACTIVE_ENGINES.includes(engine)) return c.json({ error: `Moteur inconnu : ${engine}.` }, 400);
      const job = ownJob(c);
      return c.json({
        interactive: readInteractive(job.dir, engine),
        segments: plannedSegments(readStoryboard(job.id)),
        usage: summarizeUsage(readUsageEvents(job.dir).filter((e) => e.step === `interactive-${engine}`)),
      });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  // Paquet zip du moteur : index.html (lecteur), story.json (manifeste) et les segments MP4.
  api.get('/jobs/:id/interactive/file', (c) => {
    try {
      const engine = c.req.query('engine') ?? 'hyperframes';
      if (!INTERACTIVE_ENGINES.includes(engine)) return c.json({ error: `Moteur inconnu : ${engine}.` }, 400);
      const job = ownJob(c);
      if (readInteractive(job.dir, engine)?.status !== 'done') return c.json({ error: 'Storyboard interactif indisponible.' }, 404);
      return c.body(readFileSync(interactiveZipPath(job.dir, engine)), 200, {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="storyboard-interactif-${engine}-${job.id.slice(0, 8)}.zip"`,
      });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  // Propose une description affinée. Rien n'est enregistré : le front ne la remplace qu'après validation.
  api.post('/jobs/:id/scenes/:sceneId/refine', async (c) => {
    const { account, login, token } = c.get('user');
    try {
      const { storyboard, index } = ownScene(c);
      const body = await readBody(c);
      const description = typeof body.description === 'string' ? body.description.trim() : storyboard.scenes[index].description;
      if (description === '') return c.json({ error: 'Description vide.' }, 400);
      if (description.length > STORYBOARD_LIMITS.descriptionMax)
        return c.json({ error: `Description limitée à ${STORYBOARD_LIMITS.descriptionMax} caractères.` }, 400);
      if (improving.has(account)) return c.json({ error: 'Amélioration déjà en cours.' }, 409);
      let refined;
      const interactive = storyboard.scenes[index].type === 'interactive';
      try {
        refined = await improve({
          account,
          login,
          token,
          prompt: buildRefineScenePrompt({ storyboard, index, description }),
          // Les libellés des choix suivent la description dans la même réponse.
          max: STORYBOARD_LIMITS.descriptionMax + (interactive ? 600 : 0),
        });
      } catch {
        return c.json({ error: 'Amélioration impossible.' }, 502);
      }
      const parsed = parseRefinedScene(refined, { interactive });
      if (parsed.description === '') return c.json({ error: 'Réponse du modèle vide.' }, 502);
      return c.json(parsed);
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  // Écrit le storyboard du job et rafraîchit son archive d'historique (sinon la réouverture verrait une maquette périmée).
  const saveStoryboard = async (job, next) => {
    writeAtomic(join(job.dir, 'storyboard.json'), JSON.stringify(next, null, 2));
    await historyStore
      .updateArchive(job.account, job.id, { storyboard: next })
      .catch((err) => console.error('[storyboard] historique impossible :', err.message));
  };

  // Étape courante : l'état réel du job, avec l'étape choisie par l'utilisateur si elle est atteignable.
  const etapeDuJob = (job) => {
    const storyboard = readStoryboard(job.id);
    const max = etapeMax({ status: job.status, storyboard, frozen: isFrozen(job.dir) });
    return resolveEtape({ max, stored: readProgression(job.dir) });
  };

  // Enregistre l'étape dans le job et dans son archive (si elle existe).
  const setEtape = async (job, etape) => {
    writeProgression(job.dir, etape);
    await historyStore
      .updateArchive(job.account, job.id, { etape })
      .catch((err) => console.error('[storyboard] historique impossible :', err.message));
  };

  // Enregistre l'étape où se trouve l'utilisateur (design, timeline, video). Refusée si elle n'est pas encore atteignable.
  api.put('/jobs/:id/etape', async (c) => {
    try {
      const job = ownJob(c);
      const body = await readBody(c);
      if (!ETAPES_PILOTABLES.includes(body.etape)) return c.json({ error: 'Étape invalide.' }, 400);
      const max = etapeMax({ status: job.status, storyboard: readStoryboard(job.id), frozen: isFrozen(job.dir) });
      if (resolveEtape({ max, stored: body.etape }) !== body.etape) return c.json({ error: 'Étape non atteignable.' }, 409);
      await setEtape(job, body.etape);
      return c.json({ etape: body.etape });
    } catch (err) {
      return fail(c, err);
    }
  });

  // Un job appartient au compte GitHub qui l'a créé : un autre compte obtient « introuvable ».
  api.get('/jobs/:id', (c) => {
    try {
      const job = ownJob(c);
      const state = states.get(job.id) ?? { events: [], error: null };
      return c.json({
        id: job.id,
        status: job.status,
        events: state.events,
        error: state.error,
        storyboard: readStoryboard(job.id),
        frozen: isFrozen(job.dir),
        etape: etapeDuJob(job),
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

  // Durée moyenne d'une séquence interactive, toutes générations confondues : un seul nombre, sans donnée personnelle.
  api.get('/estimates/sequence', async (c) => {
    const { sequence } = averagesOf(await usageStore.all());
    return c.json({ ms: sequence.samples > 0 ? sequence.ms : null });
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

  // Brouillon du script d'une session d'écriture, enregistré pendant la saisie. Script vide : brouillon supprimé.
  api.put('/drafts/:id', async (c) => {
    try {
      const body = await readBody(c);
      const script = typeof body.script === 'string' ? body.script : '';
      if (script.length > STORYBOARD_LIMITS.scriptMax)
        return c.json({ error: `Script limité à ${STORYBOARD_LIMITS.scriptMax} caractères.` }, 400);
      await historyStore.saveDraft(c.get('user').account, c.req.param('id'), script);
      return c.json({ ok: true });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  // Historique du compte : le job en cours (s'il existe), puis archives et brouillons, les plus récents d'abord.
  api.get('/history', async (c) => {
    const { account } = c.get('user');
    const running = activeJobId(account);
    const live = running
      ? [{ kind: 'job', id: running, title: defaultTitle(null, readRequest(running)?.script), status: getJob(running).status }]
      : [];
    return c.json({ items: [...live, ...(await historyStore.list(account))] });
  });

  api.patch('/history/:id', async (c) => {
    try {
      const body = await readBody(c);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (title === '' || title.length > TITLE_MAX) return c.json({ error: `Titre de 1 à ${TITLE_MAX} caractères.` }, 400);
      if (!(await historyStore.rename(c.get('user').account, c.req.param('id'), title)))
        return c.json({ error: 'Entrée introuvable.' }, 404);
      return c.json({ ok: true });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  api.delete('/history/:id', async (c) => {
    try {
      const id = c.req.param('id');
      if (isActiveJob(id)) throw new SessionError('Génération en cours : annulez-la avant de la supprimer.', 409);
      await historyStore.remove(c.get('user').account, id);
      return c.json({ ok: true });
    } catch (err) {
      return fail(c, err, 400);
    }
  });

  // Rouvre une génération archivée : remise en mémoire du job (même id), puis le front l'affiche comme une génération en cours.
  api.post('/history/:id/open', async (c) => {
    try {
      const id = c.req.param('id');
      const { account } = c.get('user');
      if (!isActiveJob(id)) {
        const entry = await historyStore.readArchive(account, id);
        if (!entry) return c.json({ error: 'Entrée introuvable.' }, 404);
        restoreJob({ id, account, status: entry.meta.status, dir: jobsDir, script: entry.meta.script, storyboard: entry.storyboard });
        const restored = getJob(id);
        if (readProgression(restored.dir) === undefined && entry.meta.etape) writeProgression(restored.dir, entry.meta.etape);
      }
      const job = ownJob(c);
      return c.json({ id: job.id, status: job.status, etape: etapeDuJob(job) });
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
