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
  if (url.pathname === '/api/me') return Response.json({ path: url.pathname, admin: true });
  return Response.json({ path: url.pathname, method: req.method, body: req.method === 'POST' ? await req.text() : undefined });
};

const app = createApp({
  env: { STUDIO_URL: 'http://studio.internal:3001', GEN_URL: 'http://gen.internal:3002' },
  fetchImpl: (req) => fakeUpstream(req),
  serveFront: false,
});
const cookie = `${COOKIE}=${seal({ token: 't', id: 1, login: 'jm', exp: Date.now() + 60_000 })}`;

test('cibles par défaut en local', () => {
  assert.deepEqual(targets({}), { '/studio': 'http://localhost:3001', '/gen': 'http://localhost:3002' });
});

test('le préfixe est retiré et le cookie transmis, sans l’hôte du gateway', async () => {
  seen.length = 0;
  const res = await app.request('http://sparks.test/studio/api/me?x=1', { headers: { cookie, host: 'sparks.test' } });
  assert.equal((await res.json()).path, '/api/me');
  assert.deepEqual(seen[0], { path: '/api/me?x=1', cookie, host: 'studio.internal:3001', hostHeader: null });

  const gen = await app.request('http://sparks.test/gen/api/sparkgen/jobs', { method: 'POST', body: 'hello', headers: { cookie } });
  assert.deepEqual(await gen.json(), { path: '/api/sparkgen/jobs', method: 'POST', body: 'hello' });
});

test('/ext/* va vers Studio sans préfixe, /studio redirige vers /studio/', async () => {
  seen.length = 0;
  await app.request('http://sparks.test/ext/tours/abc', { method: 'PUT', body: 'x' });
  assert.equal(seen[0].path, '/ext/tours/abc');
  const res = await app.request('http://sparks.test/studio');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/studio/');
});

test('flux SSE et redirections amont passent tels quels', async () => {
  const sse = await app.request('http://sparks.test/studio/events');
  assert.equal(sse.headers.get('content-type'), 'text/event-stream');
  assert.equal(await sse.text(), 'data: 1\n\n');
  const moved = await app.request('http://sparks.test/gen/moved', { headers: { cookie } });
  assert.equal(moved.status, 302);
  assert.equal(moved.headers.get('location'), '/elsewhere');
});

test('/api/sparks/me : 401 sans session, login et rôle avec session', async () => {
  assert.equal((await app.request('http://sparks.test/api/sparks/me')).status, 401);
  const res = await app.request('http://sparks.test/api/sparks/me', { headers: { cookie } });
  assert.deepEqual(await res.json(), { login: 'jm', admin: true });
});

test('/api/sparks/me : Studio injoignable, simple utilisateur', async () => {
  const down = createApp({ env: { STUDIO_URL: 'http://studio.internal:3001' }, fetchImpl: () => Promise.reject(new Error('down')), serveFront: false });
  const res = await down.request('http://sparks.test/api/sparks/me', { headers: { cookie } });
  assert.equal((await res.json()).admin, false);
});

test('Gen : la page et son API sont relayées à tout compte connecté ; l’accès est contrôlé par Gen', async () => {
  assert.equal((await app.request('http://sparks.test/gen/')).status, 401);

  const member = createApp({
    env: { STUDIO_URL: 'http://studio.internal:3001', GEN_URL: 'http://gen.internal:3002' },
    fetchImpl: (req) => (new URL(req.url).pathname === '/api/me' ? Response.json({ admin: false }) : fakeUpstream(req)),
    serveFront: false,
  });
  seen.length = 0;
  const page = await member.request('http://sparks.test/gen/moved', { headers: { cookie } });
  assert.equal(page.status, 302);
  assert.equal(seen.length, 1);

  const ok = await member.request('http://sparks.test/gen/api/x', { headers: { cookie } });
  assert.equal((await ok.json()).path, '/api/x');
});

test('Gen : un non-admin peut demander l’accès bêta et atteindre les routes d’accès (Gen répond 403 au besoin)', async () => {
  const member = createApp({
    env: { STUDIO_URL: 'http://studio.internal:3001', GEN_URL: 'http://gen.internal:3002' },
    fetchImpl: (req) => (new URL(req.url).pathname === '/api/me' ? Response.json({ admin: false }) : fakeUpstream(req)),
    serveFront: false,
  });
  seen.length = 0;
  const request = await member.request('http://sparks.test/gen/api/sparkgen/beta-request', { method: 'POST', headers: { cookie } });
  assert.equal(request.status, 200);
  assert.equal(seen[0].path, '/api/sparkgen/beta-request');

  const list = await member.request('http://sparks.test/gen/api/sparkgen/beta-requests', { headers: { cookie } });
  assert.equal(list.status, 200);
  assert.equal(seen.at(-1).path, '/api/sparkgen/beta-requests');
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

test('après déconnexion, /auth/login force le choix du compte GitHub jusqu’à la connexion', async () => {
  process.env.GITHUB_CLIENT_ID = 'cid';
  process.env.GITHUB_CLIENT_SECRET = 'secret';
  process.env.PUBLIC_URL = 'https://sparks.test';
  const github = async (req) => {
    const url = typeof req === 'string' ? req : req.url;
    if (url === 'https://github.com/login/oauth/access_token') return Response.json({ access_token: 'gho_test' });
    if (url === 'https://api.github.com/user') return Response.json({ id: 1, login: 'jm' });
    throw new Error(`URL inattendue : ${url}`);
  };
  const oauth = createApp({ env: {}, fetchImpl: github, serveFront: false });

  const login = () => oauth.request('http://sparks.test/auth/login');
  assert.doesNotMatch((await login()).headers.get('location'), /prompt=select_account/);

  const out = await oauth.request('http://sparks.test/auth/logout', { method: 'POST', headers: { cookie } });
  assert.match(out.headers.get('set-cookie'), /sparks_switch=1/);
  const switchCookie = 'sparks_switch=1';
  assert.match((await oauth.request('http://sparks.test/auth/login', { headers: { cookie: switchCookie } })).headers.get('location'), /prompt=select_account/);

  const cb = await oauth.request('http://sparks.test/auth/callback?code=c&state=s1', { headers: { cookie: `sparks_state=s1; ${switchCookie}` } });
  assert.equal(cb.status, 302);
  assert.match(cb.headers.get('set-cookie'), /sparks_switch=;/);
  assert.doesNotMatch((await oauth.request('http://sparks.test/auth/login')).headers.get('location'), /prompt=select_account/);
});

