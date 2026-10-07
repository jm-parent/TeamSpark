import { CopilotClient } from '@github/copilot-sdk';
import { API_RATES_USD_PER_MILLION, blendedEurPerMillion, ratesFor } from './pricing.mjs';

const TTL_MS = 10 * 60_000;
const LIST_TIMEOUT_MS = 15_000;
const cache = new Map();

async function accountModels(token) {
  const client = new CopilotClient({ gitHubToken: token, useLoggedInUser: false });
  try {
    await client.start();
    let timer;
    const timeout = new Promise((_, rej) => (timer = setTimeout(() => rej(new Error('Délai dépassé.')), LIST_TIMEOUT_MS)));
    return await Promise.race([client.listModels(), timeout]).finally(() => clearTimeout(timer));
  } finally {
    await client.stop().catch(() => {});
  }
}

// Modèles du compte ∩ table de tarifs ; si le SDK échoue, la table seule (le serveur reste la source de vérité).
export async function listModels(userId, token) {
  const hit = cache.get(userId);
  if (hit && hit.until > Date.now()) return hit.models;

  const names = new Map();
  try {
    for (const m of await accountModels(token)) if (m.policy?.state !== 'disabled') names.set(m.id, m.name);
  } catch {
    /* repli sur la table */
  }
  let ids = [...names.keys()].filter((id) => ratesFor(id));
  const fromSdk = ids.length > 0;
  if (!fromSdk) ids = Object.keys(API_RATES_USD_PER_MILLION);

  const models = ids.map((id) => ({ id, name: names.get(id) ?? id, eurPerMillion: blendedEurPerMillion(id) }));
  cache.set(userId, { models, until: Date.now() + (fromSdk ? TTL_MS : 60_000) });
  return models;
}
