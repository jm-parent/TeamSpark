import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Hono } from 'hono';
import { fakeTour } from './tour-fixture.mjs';
import { mountTourRoutes } from './tour-routes.mjs';
import { createTourStore } from './tours.mjs';

// La vraie garde (cookie GitHub) est celle de mountAuth ; ici le compte d'essai vient d'un en-tête.
function makeApp() {
  const app = new Hono();
  app.use('/api/*', async (c, next) => {
    c.set('user', { id: c.req.header('x-user') ?? 'u1' });
    await next();
  });
  mountTourRoutes(app, createTourStore({ root: mkdtempSync(join(tmpdir(), 'tour-routes-')) }));
  return app;
}

const json = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const create = async (app) => (await app.request('/api/tours', json({ url: 'https://app.example.com' }))).json();

const upload = (app, id, token, journal, files = {}) => {
  const fd = new FormData();
  if (journal !== undefined) fd.append('journal', typeof journal === 'string' ? journal : JSON.stringify(journal));
  for (const [name, buf] of Object.entries(files)) fd.append(name, new Blob([buf]), name);
  return app.request(`/ext/tours/${id}`, { method: 'PUT', headers: token ? { authorization: `Bearer ${token}` } : {}, body: fd });
};

test('parcours complet : création, envoi par l\'extension, relecture, captures, suppression', async () => {
  const app = makeApp();
  const created = await app.request('/api/tours', json({ url: 'https://app.example.com' }));
  assert.equal(created.status, 201);
  const { id, token } = await created.json();

  const { journal, files } = fakeTour();
  const sent = await upload(app, id, token, journal, files);
  assert.equal(sent.status, 200);
  assert.deepEqual(await sent.json(), { ok: true });

  const got = await (await app.request(`/api/tours/${id}`)).json();
  assert.equal(got.status, 'received');
  assert.match(got.markdown, /^# Visite : /);
  assert.equal(got.tour.shots.length, 2);

  const shot = await app.request(`/api/tours/${id}/shots/s04`);
  assert.equal(shot.status, 200);
  assert.equal(shot.headers.get('content-type'), 'image/png');
  assert.equal(shot.headers.get('x-content-type-options'), 'nosniff');

  assert.equal((await upload(app, id, token, journal, files)).status, 401);
  assert.equal((await app.request(`/api/tours/${id}`, { headers: { 'x-user': 'u2' } })).status, 404);
  assert.equal((await app.request(`/api/tours/${id}/shots/s04`, { headers: { 'x-user': 'u2' } })).status, 404);
  assert.equal((await app.request(`/api/tours/${id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await app.request(`/api/tours/${id}`)).status, 404);
});

test('création : URL invalide refusée avec un message français', async () => {
  const res = await makeApp().request('/api/tours', json({ url: 'ftp://x' }));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /http\(s\)/);
});

test('création : un corps JSON null est refusé avec 400', async () => {
  const res = await makeApp().request('/api/tours', json(null));
  assert.equal(res.status, 400);
});

test('envoi : sans jeton, mauvais jeton ou session inconnue → 401, jeton non consommé', async () => {
  const app = makeApp();
  const { id, token } = await create(app);
  const { journal, files } = fakeTour();
  for (const [sid, tok] of [[id, undefined], [id, 'x'.repeat(43)], ['inconnue', token]]) {
    const res = await upload(app, sid, tok, journal, files);
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, 'Session de visite invalide ou expirée.');
  }
  assert.equal((await upload(app, id, token, journal, files)).status, 200);
});

test('envoi : journal manquant, illisible ou invalide → 400, jeton non consommé', async () => {
  const app = makeApp();
  const { id, token } = await create(app);
  const { journal, files } = fakeTour();
  for (const bad of [undefined, 'pas du json', { ...journal, version: 2 }]) {
    assert.equal((await upload(app, id, token, bad, files)).status, 400);
  }
  assert.equal((await upload(app, id, token, journal, files)).status, 200);
});