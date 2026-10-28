// Lance StoryBoard en local sans IA ni OAuth GitHub, avec des données mockées.
// Usage : npm run dev:mock (depuis apps/sparkgen), puis ouvrir http://localhost:5174/gen/
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { COOKIE, SESSION_MS, seal } from '@sparks/auth';
import { createApp } from '../server/index.mjs';
import { createSessions } from '../server/sessions.mjs';
import { restoreJob, endJob } from '../server/jobs.mjs';
import { seedDemo } from '../server/demo/seed.mjs';
import { frameCount, readVideo, videoFile, writeVideo } from '../server/video.mjs';
import { MOCK_USER, MOCK_SCRIPT, mockStoryboard, mockRichStoryboard, mockPlan, sceneHtml } from './mock-data.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = join(here, '.data');
const JOBS = join(DATA, 'jobs');
const USAGE = join(DATA, 'usage');
const HISTORY = join(DATA, 'history');
for (const d of [JOBS, USAGE, HISTORY]) mkdirSync(d, { recursive: true });

// Valeurs factices, uniquement pour le développement local.
process.env.SESSION_SECRET ??= 'dev-mock-secret-not-for-production';
process.env.STUDIO_ADMINS = MOCK_USER.login;
process.env.SPARKGEN_JOBS_DIR = JOBS;
process.env.SPARKGEN_USAGE_DIR = USAGE;
process.env.SPARKGEN_HISTORY_DIR = HISTORY;

const ACCOUNT = String(MOCK_USER.id);
const log = (msg) => console.log(`[mock] ${msg}`);

// Faux worker : même contrat que runner.mjs, sans processus ni appel IA.
function fakeStartWorker({ mode, jobId, jobDir, settleJob = true, onEvent = () => {}, onEnd = () => {} }) {
  setTimeout(() => {
    try {
      if (mode === 'storyboard') {
        const { script } = JSON.parse(readFileSync(join(jobDir, 'request.json'), 'utf8'));
        onEvent({ type: 'step', message: 'Mock : génération du storyboard' });
        writeFileSync(join(jobDir, 'storyboard.json'), JSON.stringify(mockStoryboard(script ?? MOCK_SCRIPT), null, 2));
      } else if (mode === 'scene') {
        const { sceneId } = JSON.parse(readFileSync(join(jobDir, 'scene.json'), 'utf8'));
        const file = join(jobDir, 'storyboard.json');
        const sb = JSON.parse(readFileSync(file, 'utf8'));
        const scene = sb.scenes.find((s) => s.id === sceneId);
        if (scene) scene.html = sceneHtml(`${scene.titre} (mock ${Date.now() % 1000})`, '#be185d');
        writeFileSync(file, JSON.stringify(sb, null, 2));
        onEvent({ type: 'log', message: 'Mock : scène régénérée' });
      } else if (mode === 'render') {
        renderPlaceholder(jobId, jobDir, onEvent, onEnd);
        return;
      } else {
        onEvent({ type: 'error', message: `Mode « ${mode} » non simulé en mock.` });
        if (settleJob) endJob(jobId, 'error');
        onEnd(false);
        return;
      }
      onEvent({ type: 'done' });
      if (settleJob) endJob(jobId, 'done');
      onEnd(true);
    } catch (err) {
      onEvent({ type: 'error', message: String(err.message ?? err) });
      if (settleJob) endJob(jobId, 'error');
      onEnd(false);
    }
  }, 300);
  return {};
}

// Vidéo factice : une mire ffmpeg de la durée totale des scènes.
function renderPlaceholder(jobId, jobDir, onEvent, onEnd) {
  const sb = JSON.parse(readFileSync(join(jobDir, 'storyboard.json'), 'utf8'));
  const frames = sb.scenes.reduce((n, s) => n + frameCount(s.duree), 0);
  const seconds = frames / 25;
  const startedAt = readVideo(jobDir)?.startedAt ?? new Date().toISOString();
  try {
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error', '-f', 'lavfi',
      '-i', `testsrc2=size=1280x720:rate=25:duration=${seconds}`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', videoFile(jobDir),
    ]);
    writeVideo(jobDir, { status: 'done', startedAt, endedAt: new Date().toISOString(), frame: frames, frames });
    onEvent({ type: 'done' });
    onEnd(true);
  } catch (err) {
    onEvent({ type: 'error', message: `Mock vidéo : ${err.message}` });
    writeVideo(jobDir, { status: 'error', startedAt, frame: 0, frames });
    onEnd(false);
  }
}

const fakeImprove = async () => `${MOCK_SCRIPT} (version améliorée par le mock)`;

// Démo guidée : son job doit exister avant createApp, qui l'enregistre en lecture seule.
await seedDemo({ jobsDir: JOBS, log: (text) => log(`démo : ${text}`) }).catch((err) => log(`démo sans vidéo : ${err.message}`));

const historyStore = createSessions({ dir: HISTORY });
const api = createApp({
  jobsDir: JOBS,
  startWorker: fakeStartWorker,
  improveScript: fakeImprove,
  historyStore,
});

// Jobs terminés seedés, visibles dans l'historique et l'éditeur.
const seeds = [
  { id: '00000000-0000-4000-8000-000000000001', script: MOCK_SCRIPT, storyboard: mockStoryboard(), withVideo: false },
  { id: '00000000-0000-4000-8000-000000000002', script: 'Démo produit : un tableau de bord clair.', storyboard: mockPlan('Démo produit : un tableau de bord clair.'), withVideo: true },
  { id: '00000000-0000-4000-8000-000000000003', script: 'Démo interactive : un parcours à embranchements.', storyboard: mockRichStoryboard(), withVideo: false },
];
for (const seed of seeds) {
  const dir = join(JOBS, seed.id);
  restoreJob({ id: seed.id, account: ACCOUNT, status: 'done', dir: JOBS, script: seed.script, storyboard: seed.storyboard });
  const now = new Date().toISOString();
  if (!(await historyStore.readArchive(ACCOUNT, seed.id))) {
    await historyStore.archive(ACCOUNT, { id: seed.id, status: 'done', script: seed.script, storyboard: seed.storyboard, createdAt: now, endedAt: now });
  }
  if (seed.withVideo && !existsSync(videoFile(dir))) {
    const frames = seed.storyboard.scenes.reduce((n, s) => n + frameCount(s.duree), 0);
    try {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `testsrc2=size=1280x720:rate=25:duration=${frames / 25}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', videoFile(dir)]);
      writeVideo(dir, { status: 'done', startedAt: now, endedAt: now, frame: frames, frames });
    } catch (err) {
      log(`vidéo factice non générée (ffmpeg absent ?) : ${err.message}`);
    }
  }
}

const sealed = seal({
  token: MOCK_USER.token,
  id: MOCK_USER.id,
  login: MOCK_USER.login,
  name: MOCK_USER.name,
  exp: Date.now() + SESSION_MS,
});

// Stub de l'app Sparks (port 3000) : seulement la session, pour le front.
const sparks = new Hono();
sparks.get('/api/sparks/me', (c) => c.json({ id: MOCK_USER.id, login: MOCK_USER.login, name: MOCK_USER.name, admin: true }));
sparks.get('/auth/login', (c) => c.text('Connexion désactivée en mock.'));
sparks.get('/auth/logout', (c) => c.redirect('/gen/'));
sparks.notFound((c) => c.json({ error: 'Introuvable (mock).' }, 404));

serve({ fetch: sparks.fetch, port: 3000 });
log('Sparks stub : http://localhost:3000');

// API StoryBoard (port 3002) : injecte toujours une session mock.
serve({
  port: 3002,
  fetch: (req) => {
    const headers = new Headers(req.headers);
    headers.set('cookie', `${COOKIE}=${sealed}`);
    return api.fetch(new Request(req.url, { method: req.method, headers, body: req.body, duplex: 'half' }));
  },
});
log('API StoryBoard : http://localhost:3002/api/sparkgen');
log(`Front (Vite) : http://localhost:5174/gen/ — utilisateur mock « ${MOCK_USER.login} »`);
