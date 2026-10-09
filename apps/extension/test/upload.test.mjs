import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Hono } from 'hono';
import { mountTourRoutes } from '../../studio/server/tour-routes.mjs';
import { createTourStore } from '../../studio/server/tours.mjs';
import { addEvent, addShot, createJournal, finalize, normalizeEvent } from '../src/journal.js';
import { buildForm, uploadVisit } from '../src/upload.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const T0 = 1_000_000;

function visit() {
  const j = createJournal('https://app.example.com/', T0);
  addEvent(j, normalizeEvent({ type: 'navigate', url: 'https://app.example.com/login', title: 'Connexion' }), T0);
  addShot(j, { url: 'https://app.example.com/login', ext: 'jpg', data: JPEG }, T0 + 900);
  return finalize(j, T0 + 5000);
}

test('buildForm : un champ journal et un fichier par capture, nommé comme dans le journal', async () => {
  const { journal, files } = visit();
  const form = buildForm(journal, files);
  assert.equal(JSON.parse(form.get('journal')).version, 1);
  const file = form.get(journal.shots[0].file);
  assert.ok(file instanceof Blob);
  assert.equal(file.size, JPEG.length);
});

test('uploadVisit : requête attendue et message d\'erreur du serveur', async () => {
  const { journal, files } = visit();
  let seen;
  const ok = async (url, init) => ((seen = { url, init }), new Response('{"ok":true}', { status: 200 }));
  await uploadVisit('https://studio.example.com', 'sess-1', 'tok', journal, files, ok);
  assert.equal(seen.url, 'https://studio.example.com/ext/tours/sess-1');
  assert.equal(seen.init.method, 'PUT');
  assert.equal(seen.init.headers.Authorization, 'Bearer tok');
  assert.ok(seen.init.body instanceof FormData);

  const refused = async () => new Response('{"error":"Journal illisible."}', { status: 400 });
  await assert.rejects(uploadVisit('https://s.example.com', 'a', 'b', journal, files, refused), /Journal illisible\./);
  const malformed = async () => new Response('{"error":{"x":1}}', { status: 400 });
  await assert.rejects(uploadVisit('https://s.example.com', 'a', 'b', journal, files, malformed), /400/);
  const html = async () => new Response('<html>', { status: 502 });
  await assert.rejects(uploadVisit('https://s.example.com', 'a', 'b', journal, files, html), /502/);
});

test('uploadVisit : accepté par les vraies routes de Studio', async () => {
  const store = createTourStore({ root: mkdtempSync(join(tmpdir(), 'ext-upload-')) });
  const app = new Hono();
  app.use('/api/*', async (c, next) => (c.set('user', { id: 'u1' }), next()));
  mountTourRoutes(app, store, {});
  const { id, token } = store.create('u1', 'https://app.example.com');
  const { journal, files } = visit();
  await uploadVisit('http://studio.test', id, token, journal, files, (url, init) => app.request(new URL(url).pathname, init));
  assert.equal(store.get(id, 'u1').status, 'received');
  await assert.rejects(uploadVisit('http://studio.test', id, token, journal, files, (url, init) => app.request(new URL(url).pathname, init)), /invalide ou expirée/);
});