// API Wake (Hono). Testable sans réseau : app.request(...) sur createApp().
import { Hono } from 'hono';
import { session } from '@sparks/auth';
import { copyFile, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { CATEGORIES, STYLES, findStyle } from './styles.mjs';
import {
  activeJob,
  createJob,
  getJob,
  hasVideo,
  hasWebp,
  isLive,
  listJobs,
  loadJobs,
  packagePath,
  publicJob,
  removeJob,
  renameJob,
  renderPath,
  setJobStatus,
  TITLE_MAX,
  videoPath,
  webpPath,
} from './jobs.mjs';
import { buildTree, readJournal, toMarkdown } from './logs.mjs';
import { startWorker } from './runner.mjs';
import { fitSource } from './source.mjs';
import { convertToWebp } from './webp.mjs';
import { writeZip } from './zip.mjs';
import { QA_TEXT } from './qa.mjs';
import { analyzeVideo, APPROACHES, checkVideo, MAX_VIDEO_BYTES, probeVideo, remuxAudio, VIDEO_TIMEOUT_MS, verifyMaxxed } from './video.mjs';
import { existsSync } from 'node:fs';

import { DEFAULT_MODEL, isKnownModel } from './models.mjs';
import { improveDescription, IMPROVE_MAX_CHARS } from './improve.mjs';
import { isAdmin } from './admin.mjs';
import { aggregate, buildJobStat, readJobStats, writeJobStat } from './stats.mjs';
import { readAccountQuota } from './quota.mjs';

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_PROMPT_CHARS = 1500;
const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// Le skill lemo-wake n'est pas vendu dans le dépôt : son dossier est fourni par l'environnement.
const SKILL_DIR = process.env.WAKE_SKILL_DIR ? resolve(process.env.WAKE_SKILL_DIR) : null;
// Skill motionmaxxing (vidéos), épinglé par SHA dans le Dockerfile.
const MOTION_DIR = process.env.WAKE_MOTION_DIR ? resolve(process.env.WAKE_MOTION_DIR) : null;
const JOBS_DIR = resolve(process.env.WAKE_JOBS_DIR ?? '.jobs');

export const githubToken = () => process.env.WAKE_GITHUB_TOKEN || process.env.GH_TOKEN || '';

const ownerOf = (user) => (user ? String(user.id ?? user.login) : null);

export function createApp({
  startJob = startWorker,
  improver = improveDescription,
  convertWebp = convertToWebp,
  prepareSource = fitSource,
  probe = probeVideo,
  analyze = analyzeVideo,
  remux = remuxAudio,
  verify = verifyMaxxed,
  token = githubToken,
  quota = readAccountQuota,
  jobsDir = JOBS_DIR,
  skillDir = SKILL_DIR,
  motionDir = MOTION_DIR,
  currentUser = session,
} = {}) {
  const app = new Hono();
  loadJobs(jobsDir);

  // Un job ne se montre qu'à son propriétaire ; un job sans propriétaire (session absente au lancement) reste ouvert.
  const ownJob = async (c) => {
    const job = getJob(c.req.param('id'));
    if (!job) return null;
    return !job.owner || ownerOf(await currentUser(c)) === job.owner ? job : null;
  };

  // Nom des fichiers téléchargés, ex. wake-<style>-<id8>.webp ; une vidéo maxxée est nommée wake-maxxed-<id8>.mp4.
  const downloadName = (job, ext) =>
    job.kind === 'video' ? `wake-maxxed-${job.id.slice(0, 8)}.${ext}` : `wake-${job.style?.slug ?? 'sans-style'}-${job.id.slice(0, 8)}.${ext}`;

  const sendFile = async (c, job, path, type, ext) => {
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-store' };
    if (c.req.query('download') === '1') headers['Content-Disposition'] = `attachment; filename="${downloadName(job, ext)}"`;
    return c.body(await readFile(path), 200, headers);
  };

  // Package ZIP (WebP + MP4) : la progression est gardée en mémoire sur le job et lue par le client.
  const buildPackage = async (job) => {
    const state = job.package;
    try {
      const qa = join(job.dir, 'out', QA_TEXT);
      await writeZip(
        packagePath(job),
        [
          { name: downloadName(job, 'webp'), path: webpPath(job) },
          { name: downloadName(job, 'mp4'), path: videoPath(job) },
          ...(existsSync(qa) ? [{ name: 'controle-qualite.txt', path: qa }] : []),
        ],
        {
          onProgress: (fraction) => {
            state.progress = Math.min(99, Math.round(fraction * 100));
            state.step = fraction < 1 ? 'Ajout des fichiers à l’archive' : 'Écriture de l’archive';
          },
        },
      );
      Object.assign(state, { status: 'done', progress: 100, step: 'Package prêt' });
    } catch (err) {
      Object.assign(state, { status: 'error', error: `Création du package impossible : ${err.message}` });
    }
  };

  app.get('/api/wake/styles', (c) =>
    c.json({
      categories: CATEGORIES,
      styles: STYLES.map(({ slug, name, icone, category, resume }) => ({ slug, name, icone, category, resume })),
    }),
  );

  app.post('/api/wake/prompt/improve', async (c) => {
    const body = await c.req.json().catch(() => null);
    const consigne = String(body?.prompt ?? '').trim();
    if (!consigne) return c.json({ error: 'Décrivez une première idée à améliorer.' }, 400);
    if (consigne.length > MAX_PROMPT_CHARS) {
      return c.json({ error: `Consigne trop longue (${MAX_PROMPT_CHARS} caractères maximum).` }, 400);
    }
    const slug = String(body?.style ?? '');
    const style = slug ? findStyle(slug) : null;
    if (slug && !style) return c.json({ error: 'Style inconnu.' }, 400);
    const model = String(body?.model ?? DEFAULT_MODEL);
    if (!isKnownModel(model)) return c.json({ error: 'Modèle inconnu.' }, 400);
    const jeton = token();
    if (!jeton) return c.json({ error: 'Jeton GitHub absent : définir WAKE_GITHUB_TOKEN.' }, 503);
    try {
      const prompt = await improver({ prompt: consigne, style, model, token: jeton });
      return c.json({ prompt: prompt.slice(0, IMPROVE_MAX_CHARS) });
    } catch (err) {
      return c.json({ error: `Amélioration impossible : ${err.message}` }, 502);
    }
  });

  // Événements du worker : étapes d'outils, usage des modèles, erreurs.
  const workerEvents = (job, usage) => (event) => {
    if (event.type === 'tool') job.tracker.observe(event.name, event.args);
    if (event.type === 'usage') usage.push(event.data);
    if (event.type === 'error') {
      job.tracker.log(`Erreur : ${event.message}`);
      setJobStatus(job.id, 'running', event.message);
    }
  };

  // Fin commune aux deux types de job : post-traitement propre au type (WebP ou son), puis statut et statistiques.
  const completeJob = async (job, { ok, message, model, usage, postProcess }) => {
    let finalOk = ok;
    let finalMessage = ok ? null : message;
    if (ok) {
      try {
        await postProcess();
        job.tracker.finish();
      } catch (err) {
        finalOk = false;
        finalMessage = err.message;
      }
    }
    setJobStatus(job.id, finalOk ? 'done' : 'error', finalMessage);
    const stat = buildJobStat({
      id: job.id,
      kind: job.kind,
      model,
      status: finalOk ? 'done' : 'error',
      createdAt: job.createdAt,
      endedAt: Date.now(),
      steps: job.tracker.snapshot(finalOk),
      usage,
    });
    return writeJobStat(job.dir, stat).catch((err) => job.tracker.log(`Statistiques non écrites : ${err.message}`));
  };

  app.post('/api/wake/jobs', async (c) => {
    const form = await c.req.formData().catch(() => null);
    const image = form?.get('image');
    // Le style est facultatif : sans champ style, l'image est animée sans direction artistique.
    const slug = String(form?.get('style') ?? '');
    const style = slug ? findStyle(slug) : null;
    if (slug && !style) return c.json({ error: 'Style inconnu.' }, 400);
    if (!(image instanceof File)) return c.json({ error: 'Image manquante.' }, 400);
    const ext = MIME_EXT[image.type];
    if (!ext) return c.json({ error: 'Format non pris en charge (JPEG, PNG ou WebP).' }, 400);
    if (image.size > MAX_IMAGE_BYTES) return c.json({ error: 'Image trop lourde (15 Mo maximum).' }, 413);
    const consigne = String(form?.get('prompt') ?? '').trim();
    if (consigne.length > MAX_PROMPT_CHARS) {
      return c.json({ error: `Consigne trop longue (${MAX_PROMPT_CHARS} caractères maximum).` }, 400);
    }
    const model = String(form?.get('model') ?? DEFAULT_MODEL);
    if (!isKnownModel(model)) return c.json({ error: 'Modèle inconnu.' }, 400);
    const jeton = token();
    if (!jeton) return c.json({ error: 'Jeton GitHub absent : définir WAKE_GITHUB_TOKEN.' }, 503);
    if (!skillDir) return c.json({ error: 'Skill lemo-wake absent : définir WAKE_SKILL_DIR.' }, 503);
    const owner = ownerOf(await currentUser(c));
    if (activeJob()) return c.json({ error: 'Une génération est déjà en cours.' }, 409);

    // L'image est lue et ramenée à 2560 px au plus avant la création du job : une image refusée ne laisse aucun job.
    const upload = join(tmpdir(), `wake-upload-${randomUUID()}.${ext}`);
    await writeFile(upload, Buffer.from(await image.arrayBuffer()));
    try {
      await prepareSource(upload);
    } catch (err) {
      await rm(upload, { force: true });
      if (err.code === 'ENOENT') return c.json({ error: 'Traitement d’image indisponible sur le serveur (ffmpeg ou ffprobe absent).' }, 500);
      return c.json({ error: 'Image illisible ou non prise en charge.' }, 400);
    }
    const job = createJob({ jobsDir, style, owner, prompt: consigne, model });
    const sourcePath = join(job.dir, `source.${ext}`);
    try {
      await copyFile(upload, sourcePath);
    } finally {
      await rm(upload, { force: true });
    }
    setJobStatus(job.id, 'running');
    const usage = [];
    try {
      startJob({
        token: jeton,
        jobDir: job.dir,
        skillDir,
        style,
        sourcePath,
        prompt: consigne,
        model,
        onEvent: workerEvents(job, usage),
        onEnd: (ok, message) =>
          completeJob(job, {
            ok,
            message,
            model,
            usage,
            postProcess: async () => {
              job.tracker.log('Conversion en WebP animé');
              try {
                await convertWebp(videoPath(job), webpPath(job));
              } catch (err) {
                throw new Error(`Conversion WebP impossible : ${err.message}`);
              }
            },
          }),
      });
    } catch (err) {
      setJobStatus(job.id, 'error', err.message);
      return c.json({ error: err.message }, 500);
    }
    return c.json(publicJob(job), 202);
  });

  // Vidéo source (MP4) maxxée : analyse ffmpeg, puis le skill motionmaxxing rend un film dont le son est celui de la source.
  app.post('/api/wake/video-jobs', async (c) => {
    const form = await c.req.formData().catch(() => null);
    const video = form?.get('video');
    const approach = String(form?.get('approach') ?? '');
    if (!APPROACHES.includes(approach)) return c.json({ error: 'Approche inconnue.' }, 400);
    if (!(video instanceof File)) return c.json({ error: 'Vidéo manquante.' }, 400);
    if (video.type !== 'video/mp4' && !video.name.toLowerCase().endsWith('.mp4')) {
      return c.json({ error: 'Format non pris en charge (MP4 uniquement).' }, 400);
    }
    if (video.size > MAX_VIDEO_BYTES) return c.json({ error: 'Vidéo trop lourde (500 Mo maximum).' }, 413);
    const consigne = String(form?.get('prompt') ?? '').trim();
    if (consigne.length > MAX_PROMPT_CHARS) {
      return c.json({ error: `Consigne trop longue (${MAX_PROMPT_CHARS} caractères maximum).` }, 400);
    }
    const model = String(form?.get('model') ?? DEFAULT_MODEL);
    if (!isKnownModel(model)) return c.json({ error: 'Modèle inconnu.' }, 400);
    const jeton = token();
    if (!jeton) return c.json({ error: 'Jeton GitHub absent : définir WAKE_GITHUB_TOKEN.' }, 503);
    if (!motionDir) return c.json({ error: 'Skill motionmaxxing absent : définir WAKE_MOTION_DIR.' }, 503);
    const owner = ownerOf(await currentUser(c));
    if (activeJob()) return c.json({ error: 'Une génération est déjà en cours.' }, 409);

    const upload = join(tmpdir(), `wake-upload-${randomUUID()}.mp4`);
    await writeFile(upload, Buffer.from(await video.arrayBuffer()));
    let info;
    try {
      info = await probe(upload);
    } catch (err) {
      await rm(upload, { force: true });
      if (err.code === 'ENOENT') return c.json({ error: 'Traitement vidéo indisponible sur le serveur (ffprobe absent).' }, 500);
      return c.json({ error: 'Vidéo illisible ou non prise en charge.' }, 400);
    }
    const refus = checkVideo(info);
    if (refus) {
      await rm(upload, { force: true });
      return c.json({ error: refus }, 400);
    }

    const job = createJob({ jobsDir, owner, prompt: consigne, model, kind: 'video', approach, title: `Vidéo : ${video.name.replace(/\.mp4$/i, '').slice(0, 60)}` });
    const sourcePath = join(job.dir, 'source.mp4');
    const analysisPath = join(job.dir, 'analysis.json');
    try {
      await copyFile(upload, sourcePath);
      await analyze(sourcePath, analysisPath, info);
    } catch (err) {
      setJobStatus(job.id, 'error', `Analyse de la vidéo impossible : ${err.message}`);
      return c.json({ error: `Analyse de la vidéo impossible : ${err.message}` }, 500);
    } finally {
      await rm(upload, { force: true });
    }

    setJobStatus(job.id, 'running');
    const usage = [];
    try {
      startJob({
        token: jeton,
        jobDir: job.dir,
        skillDir: motionDir,
        style: null,
        sourcePath,
        prompt: consigne,
        model,
        mode: 'video',
        approach,
        analysisPath,
        outputPath: renderPath(job),
        timeoutMs: VIDEO_TIMEOUT_MS,
        onEvent: workerEvents(job, usage),
        onEnd: (ok, message) =>
          completeJob(job, {
            ok,
            message,
            model,
            usage,
            postProcess: async () => {
              job.tracker.log('Assemblage du son d’origine');
              await remux(renderPath(job), sourcePath, videoPath(job), { hasAudio: Boolean(info.audioCodec) });
              const refusFinal = await verify(sourcePath, videoPath(job));
              if (refusFinal) {
                await rm(videoPath(job), { force: true });
                throw new Error(refusFinal);
              }
            },
          }),
      });
    } catch (err) {
      setJobStatus(job.id, 'error', err.message);
      return c.json({ error: err.message }, 500);
    }
    return c.json(publicJob(job), 202);
  });


  app.get('/api/wake/jobs/:id', async (c) => {
    const job = await ownJob(c);
    return job ? c.json(publicJob(job)) : c.json({ error: 'Job introuvable.' }, 404);
  });

  app.get('/api/wake/jobs/:id/video', async (c) => {
    const job = await ownJob(c);
    if (!job || job.status !== 'done' || !hasVideo(job)) return c.json({ error: 'Vidéo indisponible.' }, 404);
    return sendFile(c, job, videoPath(job), 'video/mp4', 'mp4');
  });

  app.get('/api/wake/jobs/:id/webp', async (c) => {
    const job = await ownJob(c);
    if (!job || job.status !== 'done' || !hasWebp(job)) return c.json({ error: 'WebP indisponible.' }, 404);
    return sendFile(c, job, webpPath(job), 'image/webp', 'webp');
  });

  app.post('/api/wake/jobs/:id/package', async (c) => {
    const job = await ownJob(c);
    if (!job) return c.json({ error: 'Job introuvable.' }, 404);
    if (job.status !== 'done' || !hasWebp(job) || !hasVideo(job)) {
      return c.json({ error: 'Package indisponible : génération terminée requise.' }, 409);
    }
    if (job.package?.status === 'running') return c.json({ error: 'Package déjà en cours de création.' }, 409);
    job.package = { status: 'running', progress: 0, step: 'Préparation de l’archive', error: null };
    buildPackage(job);
    return c.json(publicJob(job), 202);
  });

  app.get('/api/wake/jobs/:id/package', async (c) => {
    const job = await ownJob(c);
    if (!job || job.package?.status !== 'done') return c.json({ error: 'Package indisponible.' }, 404);
    return sendFile(c, job, packagePath(job), 'application/zip', 'zip');
  });

  // Journal du job : arborescence des étapes et des appels avec durées. Le JSON contient aussi le journal complet.
  app.get('/api/wake/jobs/:id/logs', async (c) => {
    const job = await ownJob(c);
    if (!job) return c.json({ error: 'Job introuvable.' }, 404);
    const events = await readJournal(job.dir);
    const tree = buildTree({ ...publicJob(job), createdAt: job.createdAt, endedAt: job.endedAt }, events);
    const format = c.req.query('format') === 'md' ? 'md' : 'json';
    c.header('Content-Disposition', `attachment; filename="wake-logs-${job.id.slice(0, 8)}.${format}"`);
    c.header('Cache-Control', 'no-store');
    if (format === 'md') {
      c.header('Content-Type', 'text/markdown; charset=utf-8');
      return c.body(toMarkdown(tree));
    }
    c.header('Content-Type', 'application/json; charset=utf-8');
    const workerError = await readFile(join(job.dir, 'worker-error.log'), 'utf8').catch(() => null);
    return c.body(JSON.stringify({ ...tree, events, workerError }, null, 2));
  });

  // Historique du compte : générations en cours à rejoindre, terminées à rouvrir (7 jours).
  app.get('/api/wake/history', async (c) => {
    const owner = ownerOf(await currentUser(c));
    if (!owner) return c.json({ error: 'Connexion requise.' }, 401);
    return c.json({ items: listJobs(owner) });
  });

  app.patch('/api/wake/history/:id', async (c) => {
    const job = await ownJob(c);
    if (!job) return c.json({ error: 'Session introuvable.' }, 404);
    const title = String((await c.req.json().catch(() => null))?.title ?? '').trim();
    if (!title || title.length > TITLE_MAX) return c.json({ error: `Titre de 1 à ${TITLE_MAX} caractères.` }, 400);
    renameJob(job, title);
    return c.json({ ok: true });
  });

  app.delete('/api/wake/history/:id', async (c) => {
    const job = await ownJob(c);
    if (!job) return c.json({ error: 'Session introuvable.' }, 404);
    if (isLive(job)) return c.json({ error: 'Génération en cours : attendez sa fin pour la supprimer.' }, 409);
    removeJob(job);
    return c.json({ ok: true });
  });

  app.get('/api/wake/jobs/:id/source', async (c) => {
    const job = await ownJob(c);
    if (!job) return c.json({ error: 'Job introuvable.' }, 404);
    const file = (await readdir(job.dir).catch(() => [])).find((name) => /^source\.(jpg|png|webp)$/.test(name));
    if (!file) return c.json({ error: 'Image source introuvable.' }, 404);
    const type = Object.entries(MIME_EXT).find(([, ext]) => file.endsWith(`.${ext}`))[0];
    return c.body(await readFile(join(job.dir, file)), 200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  });

  app.get('/api/wake/admin/stats', async (c) => {
    const user = await currentUser(c);
    if (!user) return c.json({ error: 'Connexion requise.' }, 401);
    if (!isAdmin(user.login)) return c.json({ error: 'Réservé aux administrateurs.' }, 403);
    // Quotas du compte Copilot porteur du jeton : une erreur ici ne bloque pas les statistiques.
    const account = await quota(token())
      .then((quotas) => ({ quotas }))
      .catch((err) => ({ error: String(err?.message ?? err).slice(0, 300) }));
    return c.json({ ...aggregate(await readJobStats(jobsDir)), account });
  });

  return app;
}
