import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './index.mjs';
import { createUsageStore } from './usage.mjs';
import { createSessions } from './sessions.mjs';
import { endJob } from './jobs.mjs';
import { storyboard } from './storyboard.fixture.mjs';
import { COOKIE, seal } from '@sparks/auth';

process.env.SESSION_SECRET = 'test-secret';
const here = dirname(fileURLToPath(import.meta.url));
const jobsDir = mkdtempSync(join(here, '.history-test-jobs-'));
const usageDir = mkdtempSync(join(here, '.history-test-usage-'));
const historyDir = mkdtempSync(join(here, '.history-test-store-'));
after(() => {
  rmSync(jobsDir, { recursive: true, force: true });
  rmSync(usageDir, { recursive: true, force: true });
  rmSync(historyDir, { recursive: true, force: true });
});

// Un compte = un identifiant de session (chaîne).
const historyStore = createSessions({ dir: historyDir });
const sessionCookie = (id) => `${COOKIE}=${seal({ token: `token-${id}`, id, login: `user${id}`, exp: Date.now() + 60_000 })}`;
const JSON_HEADERS = { 'content-type': 'application/json' };

// Worker factice : termine le job puis appelle onEnd, comme le runner.
const finishing = ({ jobId, jobDir, onEnd }) => {
  writeFileSync(join(jobDir, 'storyboard.json'), JSON.stringify(storyboard()));
  endJob(jobId, 'done');
  onEnd(true);
};
const makeApp = (overrides = {}) =>
  createApp({
    jobsDir,
    startWorker: finishing,
    usageStore: createUsageStore({ dir: usageDir }),
    historyStore,
    accessStore: { isAllowed: async () => true },
    admins: new Set(),
    ...overrides,
  });
const send = (app, method, path, body, account) =>
  app.request(`/api/sparkgen${path}`, {
    method,
    headers: { cookie: sessionCookie(account), ...(body === undefined ? {} : JSON_HEADERS) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const listHistory = async (app, account) => (await (await send(app, 'GET', '/history', undefined, account)).json()).items;

// L'archive est écrite de façon asynchrone après la fin du job.
const waitFor = async (check) => {
  for (let i = 0; i < 100; i++) {
    const value = await check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('délai dépassé');
};

test('un brouillon apparaît dans l’historique, disparaît au lancement et laisse une archive', async () => {
  const app = makeApp();
  assert.equal((await send(app, 'PUT', '/drafts/s-21', { script: 'Mon script' }, '21')).status, 200);
  assert.deepEqual((await listHistory(app, '21')).map((i) => [i.kind, i.id]), [['draft', 's-21']]);

  const res = await send(app, 'POST', '/storyboards', { script: 'Mon script', sessionId: 's-21' }, '21');
  assert.equal(res.status, 202);
  const { id: jobId } = await res.json();

  const items = await waitFor(async () => {
    const list = await listHistory(app, '21');
    return list.some((i) => i.kind === 'archive') ? list : undefined;
  });
  assert.deepEqual(items.map((i) => [i.kind, i.id, i.status]), [['archive', jobId, 'done']]);
});

test('un brouillon trop long est refusé avec 400', async () => {
  const res = await send(makeApp(), 'PUT', '/drafts/s-22', { script: 'x'.repeat(8001) }, '22');
  assert.equal(res.status, 400);
});

test('un job en cours est en tête de l’historique et ne peut pas être supprimé', async () => {
  const app = makeApp({ startWorker: () => {} });
  const { id: jobId } = await (await send(app, 'POST', '/storyboards', { script: 'Un script en cours' }, '23')).json();
  const [live] = await listHistory(app, '23');
  assert.equal(live.kind, 'job');
  assert.equal(live.id, jobId);
  assert.equal(live.title, 'Un script en cours');
  assert.equal((await send(app, 'DELETE', `/history/${jobId}`, undefined, '23')).status, 409);
});

test('une archive se renomme (titre validé), puis se supprime', async () => {
  const app = makeApp();
  await historyStore.archive('24', {
    id: 'arch-24',
    status: 'done',
    script: 'Script',
    storyboard: storyboard(),
    createdAt: '2025-01-01T00:00:00.000Z',
    endedAt: '2025-01-01T00:01:00.000Z',
  });
  assert.equal((await send(app, 'PATCH', '/history/arch-24', { title: '  Nouveau titre  ' }, '24')).status, 200);
  assert.equal((await send(app, 'PATCH', '/history/arch-24', { title: '   ' }, '24')).status, 400);
  assert.equal((await send(app, 'PATCH', '/history/arch-24', { title: 'x'.repeat(81) }, '24')).status, 400);
  assert.equal((await listHistory(app, '24'))[0].title, 'Nouveau titre');

  assert.equal((await send(app, 'DELETE', '/history/arch-24', undefined, '24')).status, 200);
  assert.deepEqual(await listHistory(app, '24'), []);
});

test('rouvrir une archive reprend l’étape d’avancement, sans dépasser ce qui est atteignable', async () => {
  const app = makeApp();
  const jobId = randomUUID();
  await historyStore.archive('27', {
    id: jobId,
    status: 'done',
    script: 'Script à valider',
    storyboard: { ...storyboard(), themeValidated: false },
    createdAt: '2025-01-01T00:00:00.000Z',
    endedAt: '2025-01-01T00:01:00.000Z',
  });
  const open = async () => (await (await send(app, 'POST', `/history/${jobId}/open`, undefined, '27')).json()).etape;
  assert.equal(await open(), 'design');

  // Timeline et vidéo ne sont pas atteignables tant que le design n'est pas validé.
  assert.equal((await send(app, 'PUT', `/jobs/${jobId}/etape`, { etape: 'timeline' }, '27')).status, 409);
  assert.equal((await send(app, 'PUT', `/jobs/${jobId}/etape`, { etape: 'video' }, '27')).status, 409);
  assert.equal((await send(app, 'PUT', `/jobs/${jobId}/etape`, { etape: 'script' }, '27')).status, 400);

  assert.equal((await send(app, 'POST', `/jobs/${jobId}/theme/validate`, undefined, '27')).status, 200);
  assert.equal((await (await send(app, 'GET', `/jobs/${jobId}`, undefined, '27')).json()).etape, 'timeline');

  const archived = await historyStore.readArchive('27', jobId);
  assert.equal(archived.meta.etape, 'timeline');
  assert.equal(archived.storyboard.themeValidated, true);
});

test('une édition de la maquette met à jour l’archive, pour que la réouverture voie la version à jour', async () => {
  const app = makeApp();
  const jobId = randomUUID();
  await historyStore.archive('28', {
    id: jobId,
    status: 'done',
    script: 'Script',
    storyboard: storyboard(),
    createdAt: '2025-01-01T00:00:00.000Z',
    endedAt: '2025-01-01T00:01:00.000Z',
  });
  await send(app, 'POST', `/history/${jobId}/open`, undefined, '28');
  const res = await send(app, 'PATCH', `/jobs/${jobId}/theme`, { nom: 'Thème modifié' }, '28');
  assert.equal(res.status, 200);
  const archived = await historyStore.readArchive('28', jobId);
  assert.equal(archived.storyboard.theme.nom, 'Thème modifié');
  assert.notEqual(archived.meta.endedAt, undefined);
  assert.equal(archived.meta.endedAt, '2025-01-01T00:01:00.000Z');
});

test('rouvrir une archive la remet en mémoire, pour son seul compte', async () => {
  const app = makeApp();
  const jobId = randomUUID();
  await historyStore.archive('25', {
    id: jobId,
    status: 'done',
    script: 'Script archivé',
    storyboard: storyboard(),
    createdAt: '2025-01-01T00:00:00.000Z',
    endedAt: '2025-01-01T00:01:00.000Z',
  });

  const res = await send(app, 'POST', `/history/${jobId}/open`, undefined, '25');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { id: jobId, status: 'done', etape: 'timeline' });
  const job = await (await send(app, 'GET', `/jobs/${jobId}`, undefined, '25')).json();
  assert.equal(job.storyboard.scenes.length, 2);

  assert.equal((await send(app, 'GET', `/jobs/${jobId}`, undefined, '26')).status, 404);
  assert.equal((await send(app, 'POST', `/history/${jobId}/open`, undefined, '26')).status, 404);
});
