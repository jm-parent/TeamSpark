import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './index.mjs';
import { endJob } from './jobs.mjs';
import { COOKIE, seal } from '@sparks/auth';

process.env.SESSION_SECRET = 'test-secret';
const here = dirname(fileURLToPath(import.meta.url));
const jobsDir = mkdtempSync(join(here, '.index-test-'));
after(() => rmSync(jobsDir, { recursive: true, force: true }));

const sessionCookie = (id) => `${COOKIE}=${seal({ token: `token-${id}`, id, login: `user${id}`, exp: Date.now() + 60_000 })}`;
const withSession = (app, id = 1) => ({
  request: (path, init = {}) => app.request(path, { ...init, headers: { cookie: sessionCookie(id), ...init.headers } }),
});

const scene = (id, duree = 10) => ({
  id,
  titre: `Titre ${id}`,
  duree,
  message: `Message ${id}`,
  texte_ecran: `Écran ${id}`,
  visuel: { type: 'texte' },
});
const STORYBOARD = {
  version: 1,
  status: 'draft',
  options: { ton: 'sobre', langue: 'fr', logo: 'ai', imageUsage: 50 },
  scenes: ['s1', 's2', 's3', 's4', 's5'].map((id) => scene(id)),
};
const OPTIONS = { ton: 'sobre', langue: 'fr', logo: 'ai', imageUsage: 50 };
const JSON_HEADERS = { 'content-type': 'application/json' };

// Remplace le worker : écrit le storyboard puis termine le job, sans processus ni réseau.
const fakeWorker = ({ mode, jobId, jobDir }) => {
  if (mode === 'storyboard') writeFileSync(join(jobDir, 'storyboard.json'), JSON.stringify(STORYBOARD));
  endJob(jobId, 'done');
};

const makeApp = (overrides = {}) => withSession(createApp({ jobsDir, startWorker: fakeWorker, ...overrides }));

const post = (app, path, files = [], instruction = 'Une présentation courte') => {
  const fd = new FormData();
  for (const file of files) fd.append('files', file);
  if (instruction) fd.append('instruction', instruction);
  return app.request(`/api/sparkgen${path}`, { method: 'POST', body: fd });
};

const createStoryboardJob = async (app) => {
  const res = await post(app, '/inputs');
  assert.equal(res.status, 202);
  return (await res.json()).id;
};

test('un envoi valide crée un job et expose le storyboard', async () => {
  const app = makeApp();
  const id = await createStoryboardJob(app);
  const res = await app.request(`/api/sparkgen/jobs/${id}`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'done');
  assert.equal(body.kind, 'storyboard');
  assert.equal(body.storyboard.scenes.length, 5);
});

test('un envoi de plus de 30 Mo est refusé avec 413', async () => {
  const big = new File([new Uint8Array(30_000_001)], 'gros.png', { type: 'image/png' });
  const res = await post(makeApp(), '/inputs', [big], '');
  assert.equal(res.status, 413);
  assert.match((await res.json()).error, /30 Mo/);
});

test('un type de fichier non autorisé est refusé avec 400', async () => {
  const app = makeApp();
  const exe = await post(app, '/inputs', [new File(['MZ'], 'virus.exe')], '');
  assert.equal(exe.status, 400);
  // Extension png mais contenu qui n'a pas la signature PNG.
  const fake = await post(app, '/inputs', [new File(['pas une image'], 'faux.png', { type: 'image/png' })], '');
  assert.equal(fake.status, 400);
});

test('un job inconnu renvoie 404', async () => {
  const res = await makeApp().request(`/api/sparkgen/jobs/${randomUUID()}`);
  assert.equal(res.status, 404);
  assert.match((await res.json()).error, /introuvable/);
});

test('sans session GitHub, l’API renvoie 401', async () => {
  const res = await createApp({ jobsDir, startWorker: fakeWorker }).request('/api/sparkgen/jobs/abc');
  assert.equal(res.status, 401);
});

test('un job n’est visible que de son compte GitHub', async () => {
  const owner = makeApp();
  const id = await createStoryboardJob(owner);
  const other = withSession(createApp({ jobsDir, startWorker: fakeWorker }), 2);
  assert.equal((await other.request(`/api/sparkgen/jobs/${id}`)).status, 404);
  assert.equal((await owner.request(`/api/sparkgen/jobs/${id}`)).status, 200);
});

test('un storyboard hors bornes est refusé en PUT avec 400', async () => {
  const app = makeApp();
  const id = await createStoryboardJob(app);
  const bad = { ...STORYBOARD, scenes: STORYBOARD.scenes.map((s, i) => (i === 0 ? { ...s, duree: 4 } : s)) };
  const res = await app.request(`/api/sparkgen/jobs/${id}/storyboard`, {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(bad),
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.error, 'Storyboard invalide.');
  assert.ok(body.errors.length > 0);
});

test('un storyboard modifié après validation est refusé en PUT avec 409', async () => {
  const app = makeApp();
  const id = await createStoryboardJob(app);
  const validated = await app.request(`/api/sparkgen/jobs/${id}/validate`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify(OPTIONS),
  });
  assert.equal(validated.status, 200);
  const res = await app.request(`/api/sparkgen/jobs/${id}/storyboard`, {
    method: 'PUT',
    headers: JSON_HEADERS,
    body: JSON.stringify(STORYBOARD),
  });
  assert.equal(res.status, 409);
});

test('la régénération ne remplace que la scène ciblée', async () => {
  const regenerated = { id: 's2', titre: 'Nouveau titre', duree: 12, message: 'M', texte_ecran: 'E', visuel: { type: 'texte' } };
  const app = makeApp({ regenerateScene: async () => JSON.stringify(regenerated) });
  const id = await createStoryboardJob(app);
  const res = await app.request(`/api/sparkgen/jobs/${id}/scenes/s2/regenerate`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ instruction: 'Plus court' }),
  });
  assert.equal(res.status, 200);
  const { storyboard } = await res.json();
  assert.equal(storyboard.scenes[1].titre, 'Nouveau titre');
  assert.equal(storyboard.scenes[0].titre, 'Titre s1');
  assert.equal(storyboard.scenes.length, 5);
});
