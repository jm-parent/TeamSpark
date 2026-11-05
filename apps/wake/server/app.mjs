// API Wake (Hono). Testable sans réseau : app.request(...) sur createApp().
import { Hono } from 'hono';
import { session } from '@sparks/auth';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { CATEGORIES, STYLES, findStyle } from './styles.mjs';
import {
  activeJob,
  createJob,
  getJob,
  hasVideo,
  isLive,
  listJobs,
  loadJobs,
  publicJob,
  removeJob,
  renameJob,
  setJobStatus,
  TITLE_MAX,
  videoPath,
} from './jobs.mjs';
import { startWorker } from './runner.mjs';
import { DEFAULT_MODEL, isKnownModel } from './models.mjs';
import { improveDescription, IMPROVE_MAX_CHARS } from './improve.mjs';
import { isAdmin } from './admin.mjs';
import { aggregate, buildJobStat, readJobStats, writeJobStat } from './stats.mjs';

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_PROMPT_CHARS = 1500;
const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// Le skill lemo-wake n'est pas vendu dans le dépôt : son dossier est fourni par l'environnement.
const SKILL_DIR = process.env.WAKE_SKILL_DIR ? resolve(process.env.WAKE_SKILL_DIR) : null;
const JOBS_DIR = resolve(process.env.WAKE_JOBS_DIR ?? '.jobs');

export const githubToken = () => process.env.WAKE_GITHUB_TOKEN || process.env.GH_TOKEN || '';

const ownerOf = (user) => (user ? String(user.id ?? user.login) : null);

export function createApp({
  startJob = startWorker,
  improver = improveDescription,
  token = githubToken,
  jobsDir = JOBS_DIR,
  skillDir = SKILL_DIR,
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

    const job = createJob({ jobsDir, style, owner, prompt: consigne, model });
    const sourcePath = join(job.dir, `source.${ext}`);
    await writeFile(sourcePath, Buffer.from(await image.arrayBuffer()));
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
        onEvent: (event) => {
          if (event.type === 'tool') job.tracker.observe(event.name, event.args);
          if (event.type === 'usage') usage.push(event.data);
          if (event.type === 'error') {
            job.tracker.log(`Erreur : ${event.message}`);
            setJobStatus(job.id, 'running', event.message);
          }
        },
        onEnd: (ok, message) => {
          if (ok) job.tracker.finish();
          setJobStatus(job.id, ok ? 'done' : 'error', ok ? null : message);
          const stat = buildJobStat({
            id: job.id,
            model,
            status: ok ? 'done' : 'error',
            createdAt: job.createdAt,
            endedAt: Date.now(),
            steps: job.tracker.snapshot(ok),
            usage,
          });
          return writeJobStat(job.dir, stat).catch((err) => job.tracker.log(`Statistiques non écrites : ${err.message}`));
        },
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
    const bytes = await readFile(videoPath(job));
    const headers = { 'Content-Type': 'video/mp4', 'Cache-Control': 'no-store' };
    if (c.req.query('download') === '1') {
      headers['Content-Disposition'] = `attachment; filename="wake-${job.style?.slug ?? 'sans-style'}-${job.id.slice(0, 8)}.mp4"`;
    }
    return c.body(bytes, 200, headers);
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
    return c.json(aggregate(await readJobStats(jobsDir)));
  });

  return app;
}
