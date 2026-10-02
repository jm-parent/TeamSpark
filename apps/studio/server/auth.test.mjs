import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.SESSION_SECRET = 'x'.repeat(40);
const { seal, unseal } = await import('./auth.mjs');

test('cookie de session : aller-retour, altération et expiration', () => {
  const data = { token: 'gho_abc', id: 1, exp: Date.now() + 60_000 };
  assert.deepEqual(unseal(seal(data)), data);

  const sealed = seal(data);
  const tampered = sealed.slice(0, -2) + (sealed.endsWith('A') ? 'BB' : 'AA');
  assert.equal(unseal(tampered), undefined);
  assert.equal(unseal(seal({ ...data, exp: Date.now() - 1 })), undefined);
  assert.ok(!Buffer.from(sealed, 'base64url').toString('latin1').includes('gho_abc'));
});
