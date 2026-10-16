import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.SESSION_SECRET = 'x'.repeat(40);
const { createApp, targets } = await import('./index.mjs');
const { safeNext } = await import('./oauth.mjs');
const { COOKIE, seal } = await import('@sparks/auth');

const seen = [];
// Fausse app amont : renvoie ce qu'elle a reçu, et un flux SSE sur /events.
const fakeUpstream = async (req) => {
  const url = new URL(req.url);
  // Pas d'en-tête Host du gateway : fetch le dérive de l'URL amont (nécessaire au routage interne d'Azure Container Apps).
  seen.push({ path: url.pathname + url.search, cookie: req.headers.get('cookie'), host: url.host, hostHeader: req.headers.get('host') });
  if (url.pathname === '/events') return new Response('data: 1\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  if (url.pathname === '/moved') return new Response(null, { status: 302, headers: { Location: '/elsewhere' } });
  return Response.json({ path: url.pathname, method: req.method, body: req.method === 'POST' ? await req.text() : undefined });
};

const app = createApp({
  env: { STUDIO_URL: 'http://studio.internal:3001', GEN_URL: 'http://gen.internal:3002' },
  fetchImpl: (req) => fakeUpstream(req),
});
const cookie = `${COOKIE}=${seal({ token: 't', id: 1, login: 'jm', exp: Date.now() + 60_000 })}`;

test('cibles par défaut en local', () => {
  assert.deepEqual(targets({}), { studio: 'http://localhost:3001', gen: 'http://localhost:3002' });
});

test('Studio est servi à la racine, cookie transmis, sans l’hôte du gateway', async () => {
  seen.length = 0;
  const res = await app.request('http://sparks.test/api/me?x=1', { headers: { cookie, host: 'sparks.test' } });
  assert.equal((await res.json()).path, '/api/me');
  assert.deepEqual(seen[0], { path: '/api/me?x=1', cookie, host: 'studio.internal:3001', hostHeader: null });
  assert.equal((await (await app.request('http://sparks.test/')).json()).path, '/');
  assert.equal((await (await app.request('http://sparks.test/assets/a.js')).json()).path, '/assets/a.js');
});

test('Gen garde son préfixe /gen, retiré vers l’amont', async () => {
  const gen = await app.request('http://sparks.test/gen/api/sparkgen/jobs', { method: 'POST', body: 'hello', headers: { cookie } });
  assert.deepEqual(await gen.json(), { path: '/api/sparkgen/jobs', method: 'POST', body: 'hello' });
  const res = await app.request('http://sparks.test/gen');
  assert.equal(res.headers.get('location'), '/gen/');
});

test('/ext/* va vers Studio sans préfixe', async () => {
  seen.length = 0;
  await app.request('http://sparks.test/ext/tours/abc', { method: 'PUT', body: 'x' });
  assert.equal(seen[0].path, '/ext/tours/abc');
});

test('/studio/… redirige vers la racine en conservant méthode et requête', async () => {
  for (const [from, to] of [['/studio', '/'], ['/studio/', '/'], ['/studio/api/me?x=1', '/api/me?x=1']]) {
    const res = await app.request(`http://sparks.test${from}`, { method: 'POST' });
    assert.equal(res.status, 308, from);
    assert.equal(res.headers.get('location'), to, from);
  }
});

test('flux SSE et redirections amont passent tels quels', async () => {
  const sse = await app.request('http://sparks.test/events');
  assert.equal(sse.headers.get('content-type'), 'text/event-stream');
  assert.equal(await sse.text(), 'data: 1\n\n');
  const moved = await app.request('http://sparks.test/gen/moved');
  assert.equal(moved.status, 302);
  assert.equal(moved.headers.get('location'), '/elsewhere');
});

test('/api/sparks/me : 401 sans session, login avec session', async () => {
  assert.equal((await app.request('http://sparks.test/api/sparks/me')).status, 401);
  const res = await app.request('http://sparks.test/api/sparks/me', { headers: { cookie } });
  assert.equal((await res.json()).login, 'jm');
});

test('/auth/login redirige vers GitHub et refuse un « next » externe', async () => {
  process.env.GITHUB_CLIENT_ID = 'cid';
  process.env.PUBLIC_URL = 'https://sparks.test';
  const res = await app.request('http://sparks.test/auth/login?next=/gen/');
  assert.equal(res.status, 302);
  assert.match(res.headers.get('location'), /^https:\/\/github\.com\/login\/oauth\/authorize\?.*client_id=cid/);
  assert.match(res.headers.get('set-cookie'), /sparks_state=/);
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', undefined]) assert.equal(safeNext(bad), '/');
  assert.equal(safeNext('/studio/#/admin'), '/studio/#/admin');
});
