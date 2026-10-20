import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './index.mjs';
import { endJob } from './jobs.mjs';
import { storyboard } from './storyboard.fixture.mjs';
import { COOKIE, seal } from '@sparks/auth';

process.env.SESSION_SECRET = 'test-secret';
const here = dirname(fileURLToPath(import.meta.url));
const jobsDir = mkdtempSync(join(here, '.index-test-'));
after(() => rmSync(jobsDir, { recursive: true, force: true }));

const sessionCookie = (id) => `${COOKIE}=${seal({ token: `token-${id}`, id, login: `user${id}`, exp: Date.now() + 60_000 })}`;
const withSession = (app, id = 1) => ({
  request: (path, init = {}) => app.request(path, { ...init, headers: { cookie: sessionCookie(id), ...init.headers } }),
});
const JSON_HEADERS = { 'content-type': 'application/json' };

// Remplace le worker : écrit le storyboard puis termine le job, sans processus ni réseau.
const fakeWorker = ({ jobId, jobDir }) => {
  writeFileSync(join(jobDir, 'storyboard.json'), JSON.stringify(storyboard()));
  endJob(jobId, 'done');
};
const makeApp = (overrides = {}, id = 1) => withSession(createApp({ jobsDir, startWorker: fakeWorker, ...overrides }), id);

const post = (app, path, body) =>
  app.request(`/api/sparkgen${path}`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) });

test('un script valide crée un job et expose le storyboard', async () => {
  const app = makeApp();
  const res = await post(app, '/storyboards', { script: 'Mon script' });
  assert.equal(res.status, 202);
  const { id } = await res.json();
  const job = await (await app.request(`/api/sparkgen/jobs/${id}`)).json();
  assert.equal(job.status, 'done');
  assert.equal(job.storyboard.scenes.length, 2);
});

test('un script vide ou trop long est refusé avec 400', async () => {
  const app = makeApp();
  assert.equal((await post(app, '/storyboards', { script: '   ' })).status, 400);
  assert.equal((await post(app, '/storyboards', {})).status, 400);
  const long = await post(app, '/storyboards', { script: 'x'.repeat(8001) });
  assert.equal(long.status, 400);
  assert.match((await long.json()).error, /8000/);
});

test('un lancement de worker qui échoue libère le compte', async () => {
  const app = makeApp({ startWorker: () => { throw new Error('Jeton Copilot absent.'); } }, 7);
  assert.equal((await post(app, '/storyboards', { script: 'a' })).status, 500);
  const retry = makeApp({}, 7);
  assert.equal((await post(retry, '/storyboards', { script: 'a' })).status, 202);
});

test('un second job pendant un job actif renvoie 409', async () => {
  const app = makeApp({ startWorker: () => {} }, 8);
  assert.equal((await post(app, '/storyboards', { script: 'a' })).status, 202);
  const res = await post(app, '/storyboards', { script: 'b' });
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /déjà en cours/);
});

test('un job inconnu renvoie 404 ; sans session, 401 ; un autre compte ne le voit pas', async () => {
  const owner = makeApp();
  assert.equal((await owner.request(`/api/sparkgen/jobs/${randomUUID()}`)).status, 404);
  assert.equal((await createApp({ jobsDir, startWorker: fakeWorker }).request('/api/sparkgen/jobs/abc')).status, 401);

  const { id } = await (await post(owner, '/storyboards', { script: 'Mon script' })).json();
  assert.equal((await makeApp({}, 2).request(`/api/sparkgen/jobs/${id}`)).status, 404);
  assert.equal((await owner.request(`/api/sparkgen/jobs/${id}`)).status, 200);
});

test('améliorer le script renvoie le texte du modèle, sans bloc Markdown', async () => {
  const seen = [];
  const app = makeApp({ improveScript: async ({ prompt }) => (seen.push(prompt), '```\nThème : néon\nScène 1 (8 s) : …\n```') }, 3);
  const res = await post(app, '/script/improve', { script: 'brouillon' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).script, 'Thème : néon\nScène 1 (8 s) : …');
  assert.match(seen[0], /brouillon/);
});

test('améliorer : script vide → 400, échec du modèle → 502, une seule requête à la fois par compte', async () => {
  assert.equal((await post(makeApp(), '/script/improve', { script: '' })).status, 400);
  assert.equal((await post(makeApp({ improveScript: async () => { throw new Error('boom'); } }, 4), '/script/improve', { script: 'a' })).status, 502);
  assert.equal((await post(makeApp({ improveScript: async () => '  ' }, 5), '/script/improve', { script: 'a' })).status, 502);

  let release;
  const slow = makeApp({ improveScript: () => new Promise((res) => (release = () => res('ok'))) }, 6);
  const first = post(slow, '/script/improve', { script: 'a' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await post(slow, '/script/improve', { script: 'a' })).status, 409);
  release();
  assert.equal((await first).status, 200);
});
