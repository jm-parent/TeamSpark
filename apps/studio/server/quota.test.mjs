import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOUNDRY_TOKEN } from './foundry.mjs';
import { readQuota, summarizeQuota } from './quota.mjs';

const premium = { isUnlimitedEntitlement: false, entitlementRequests: 20000, usedRequests: 14380, remainingPercentage: 28.14, resetDate: '2026-10-14T00:00:00Z', tokenBasedBilling: true };

test('le quota premium est résumé', () => {
  const now = new Date('2026-10-14T12:00:00Z');
  assert.deepEqual(summarizeQuota({ chat: { remainingPercentage: 100 }, premium_interactions: premium }, now), {
    source: 'copilot',
    unlimited: false,
    percentUsed: 71.9,
    used: 14380,
    entitlement: 20000,
    unit: 'crédits',
    resetDate: '2026-11-01T00:00:00.000Z',
  });
  assert.equal(summarizeQuota({ premium_interactions: { ...premium, isUnlimitedEntitlement: true } }).percentUsed, 0);
  assert.equal(summarizeQuota({ premium_interactions: { ...premium, remainingPercentage: -4 } }).percentUsed, 100);
  assert.equal(summarizeQuota({ premium_interactions: { ...premium, tokenBasedBilling: false } }).unit, 'requêtes');
  assert.equal(summarizeQuota({ premium_interactions: premium }, new Date('2026-12-31T23:59:59Z')).resetDate, '2027-01-01T00:00:00.000Z');
  assert.equal(summarizeQuota({}), null);
});

test('Foundry : pas d’appel Copilot ; sinon résultat mis en cache', async () => {
  assert.deepEqual(await readQuota(1, FOUNDRY_TOKEN, () => assert.fail('appel inattendu')), { source: 'foundry' });
  let calls = 0;
  const fetcher = async () => (calls++, { premium_interactions: premium });
  const a = await readQuota(42, 'ghu_x', fetcher);
  const b = await readQuota(42, 'ghu_x', fetcher);
  assert.equal(a.percentUsed, 71.9);
  assert.equal(b, a);
  assert.equal(calls, 1);
  assert.deepEqual(await readQuota(43, 'ghu_y', async () => ({})), { source: 'copilot', unknown: true });
});
