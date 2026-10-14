import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOUNDRY_TOKEN } from './foundry.mjs';
import { readQuota, summarizeQuota } from './quota.mjs';

const premium = { isUnlimitedEntitlement: false, entitlementRequests: 20000, usedRequests: 14380, remainingPercentage: 28.14, resetDate: '2026-11-01T00:00:00Z', tokenBasedBilling: true };

test('le quota premium est résumé', () => {
  assert.deepEqual(summarizeQuota({ chat: { remainingPercentage: 100 }, premium_interactions: premium }), {
    source: 'copilot',
    unlimited: false,
    percentRemaining: 28.1,
    used: 14380,
    entitlement: 20000,
    unit: 'crédits',
    resetDate: '2026-11-01T00:00:00Z',
  });
  assert.equal(summarizeQuota({ premium_interactions: { ...premium, isUnlimitedEntitlement: true } }).percentRemaining, 100);
  assert.equal(summarizeQuota({ premium_interactions: { ...premium, remainingPercentage: -4 } }).percentRemaining, 0);
  assert.equal(summarizeQuota({ premium_interactions: { ...premium, tokenBasedBilling: false } }).unit, 'requêtes');
  assert.equal(summarizeQuota({}), null);
});

test('Foundry : pas d’appel Copilot ; sinon résultat mis en cache', async () => {
  assert.deepEqual(await readQuota(1, FOUNDRY_TOKEN, () => assert.fail('appel inattendu')), { source: 'foundry' });
  let calls = 0;
  const fetcher = async () => (calls++, { premium_interactions: premium });
  const a = await readQuota(42, 'ghu_x', fetcher);
  const b = await readQuota(42, 'ghu_x', fetcher);
  assert.equal(a.percentRemaining, 28.1);
  assert.equal(b, a);
  assert.equal(calls, 1);
  assert.deepEqual(await readQuota(43, 'ghu_y', async () => ({})), { source: 'copilot', unknown: true });
});
