import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hono } from 'hono';

process.env.SESSION_SECRET = 'x'.repeat(40);
const { COOKIE, requireSession, seal, unseal } = await import('./index.mjs');

test('cookie de session : aller-retour, altération et expiration', () => {
  const data = { token: 'gho_abc', id: 1, exp: Date.now() + 60_000 };
  assert.deepEqual(unseal(seal(data)), data);

  const sealed = seal(data);
  const tampered = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'BB' : 'AA');
  assert.equal(unseal(tampered), undefined);
  assert.equal(unseal(seal({ ...data, exp: Date.now() - 1 })), undefined);
  assert.ok(!Buffer.from(sealed, 'base64url').toString('latin1').includes('gho_abc'));
});

test('requireSession : 401 sans cookie, utilisateur posé avec un cookie valide', async () => {
  const app = new Hono();
  app.use('/api/*', requireSession);
  app.get('/api/me', (c) => c.json(c.get('user')));

  assert.equal((await app.request('/api/me')).status, 401);

  const cookie = `${COOKIE}=${seal({ token: 't', id: 7, login: 'jm', exp: Date.now() + 60_000 })}`;
  const res = await app.request('/api/me', { headers: { cookie } });
  assert.equal(res.status, 200);
  const user = await res.json();
  assert.equal(user.account, '7');
  assert.equal(user.token, 't');
});
