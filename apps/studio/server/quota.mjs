import { CopilotClient } from '@github/copilot-sdk';
import { isFoundryToken } from './foundry.mjs';

const TTL_MS = 60_000;
const TIMEOUT_MS = 15_000;
const cache = new Map();

// Réduit les instantanés du SDK au quota « premium » (celui que consomment les générations).
// Le quota est remis à zéro le 1er de chaque mois : la date du SDK n'est pas fiable.
const nextMonthStart = (now) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();

export function summarizeQuota(snapshots, now = new Date()) {
  const q = snapshots?.premium_interactions;
  if (!q) return null;
  const unlimited = Boolean(q.isUnlimitedEntitlement);
  return {
    source: 'copilot',
    unlimited,
    percentUsed: unlimited ? 0 : Math.min(100, Math.max(0, Math.round((100 - q.remainingPercentage) * 10) / 10)),
    used: q.usedRequests,
    entitlement: q.entitlementRequests,
    unit: q.tokenBasedBilling ? 'crédits' : 'requêtes',
    resetDate: nextMonthStart(now),
  };
}

async function fetchSnapshots(token) {
  const client = new CopilotClient({ gitHubToken: token, useLoggedInUser: false });
  try {
    await client.start();
    let timer;
    const timeout = new Promise((_, rej) => (timer = setTimeout(() => rej(new Error('Délai dépassé.')), TIMEOUT_MS)));
    const { quotaSnapshots } = await Promise.race([client.rpc.account.getQuota({ gitHubToken: token }), timeout]).finally(() => clearTimeout(timer));
    return quotaSnapshots;
  } finally {
    await client.stop().catch(() => {});
  }
}

// Foundry : le quota est géré par l'équipe, pas par le compte GitHub. Mis en cache une minute par compte.
export async function readQuota(userId, token, fetcher = fetchSnapshots) {
  if (isFoundryToken(token)) return { source: 'foundry' };
  const hit = cache.get(userId);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = summarizeQuota(await fetcher(token)) ?? { source: 'copilot', unknown: true };
  cache.set(userId, { value, until: Date.now() + TTL_MS });
  return value;
}
