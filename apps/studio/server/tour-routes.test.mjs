import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Hono } from 'hono';
import { fakeTour } from './tour-fixture.mjs';
import { mountTourRoutes } from './tour-routes.mjs';
import { TourSessionError, createTourStore } from './tours.mjs';

// La vraie garde (cookie GitHub) est celle de mountAuth ; ici le compte d'essai vient d'un en-tête.
function makeApp(deps = {}) {
  const app = new Hono();
  app.use('/api/*', async (c, next) => {
    c.set('user', { id: c.req.header('x-user') ?? 'u1' });
    await next();
  });
  mountTourRoutes(app, createTourStore({ root: mkdtempSync(join(tmpdir(), 'tour-routes-')) }), deps);
  return app;
}

const json = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const asUser2 = { ...json({}), headers: { 'content-type': 'application/json', 'x-user': 'u2' } };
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

test('analyse : refusée tant que la visite n\'est pas reçue, puis lancée avec le contexte de la visite', async () => {
  const calls = [];
  const app = makeApp({ startTourAnalysis: async (user, input) => (calls.push({ user, input }), 'job-1') });
  const { id, token } = await create(app);
  assert.equal((await app.request(`/api/tours/${id}/analyze`, json({}))).status, 409);

  const { journal, files } = fakeTour();
  await upload(app, id, token, journal, files);
  const res = await app.request(`/api/tours/${id}/analyze`, json({ title: '  Gestion de rapports  ' }));
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { id: 'job-1' });
  assert.equal(calls[0].user.id, 'u1');
  assert.equal(calls[0].input.title, 'Gestion de rapports');
  assert.match(calls[0].input.markdown, /^# Visite : /);
  assert.equal(calls[0].input.shots.length, 2);

  await app.request(`/api/tours/${id}/analyze`, json({}));
  assert.equal(calls[1].input.title, 'app.example.com');
  assert.equal((await app.request(`/api/tours/${id}/analyze`, asUser2)).status, 404);
  assert.equal(calls.length, 2);
});

test('analyse : un job déjà actif remonte en 429 avec son message', async () => {
  const app = makeApp({
    startTourAnalysis: async () => {
      throw new TourSessionError('Une génération est déjà en cours pour ce compte.', 429);
    },
  });
  const { id, token } = await create(app);
  const { journal, files } = fakeTour();
  await upload(app, id, token, journal, files);
  const res = await app.request(`/api/tours/${id}/analyze`, json({}));
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, 'Une génération est déjà en cours pour ce compte.');
});

test('markdown : régénéré à partir des corrections de l\'utilisateur, sans modifier la visite', async () => {
  const app = makeApp();
  const { id, token } = await create(app);
  assert.equal((await app.request(`/api/tours/${id}/markdown`, json({}))).status, 409);

  const { journal, files } = fakeTour();
  await upload(app, id, token, journal, files);
  const res = await app.request(
    `/api/tours/${id}/markdown`,
    json({ title: 'Gestion de rapports', labels: ['Se connecter'], removedSteps: [1], maskedEvents: [1], interpretation: 'Un outil de rapports.' }),
  );
  assert.equal(res.status, 200);
  const { markdown } = await res.json();
  assert.match(markdown, /^# Visite : Gestion de rapports\n/);
  assert.match(markdown, /1\. Se connecter — /);
  assert.match(markdown, /saisie dans « Email » \(valeur masquée\)/);
  assert.ok(!markdown.includes('Tableau de bord'));
  assert.match(markdown, /## Interprétations[\s\S]*Un outil de rapports\./);

  const stored = await (await app.request(`/api/tours/${id}`)).json();
  assert.match(stored.markdown, /2\. Tableau de bord/);
  assert.equal((await app.request(`/api/tours/${id}/markdown`, asUser2)).status, 404);
  const hostile = await app.request(`/api/tours/${id}/markdown`, json({ title: 5, labels: 'x', removedSteps: null, maskedEvents: { a: 1 } }));
  assert.equal(hostile.status, 200);
});