// Quotas Copilot du compte porteur du jeton Wake, lus par le SDK (RPC account.getQuota).
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CopilotClient } from '@github/copilot-sdk';

const LABELS = { chat: 'Chat', completions: 'Complétions', premium_interactions: 'Requêtes premium' };

export async function readAccountQuota(gitHubToken, { createClient = (options) => new CopilotClient(options) } = {}) {
  if (!gitHubToken) throw new Error('Jeton GitHub absent.');
  const baseDirectory = await mkdtemp(join(tmpdir(), 'wake-quota-'));
  const client = createClient({ useLoggedInUser: false, baseDirectory });
  try {
    await client.start();
    const { quotaSnapshots } = await client.rpc.account.getQuota({ gitHubToken });
    return Object.entries(quotaSnapshots)
      .filter(([, s]) => s)
      .map(([key, s]) => ({
        key,
        label: LABELS[key] ?? key,
        unlimited: s.isUnlimitedEntitlement,
        included: s.entitlementRequests,
        used: s.usedRequests,
        remainingPercent: s.remainingPercentage,
        overage: s.overage,
        overageAllowed: s.overageAllowedWithExhaustedQuota,
        resetDate: s.resetDate ?? null,
      }));
  } finally {
    await client.stop().catch(() => {});
    await rm(baseDirectory, { recursive: true, force: true });
  }
}
