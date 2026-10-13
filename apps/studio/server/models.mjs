import { CopilotClient } from '@github/copilot-sdk';
import { FOUNDRY_MODEL, isFoundryToken } from './foundry.mjs';
import { TIERS, blendedEurPerMillion } from './pricing.mjs';

// Foundry : un seul modèle, sans appel au SDK Copilot.
const FOUNDRY_TIERS = TIERS.filter((t) => t.id === FOUNDRY_MODEL).map((t) => ({ id: t.id, name: t.name, minDuration: t.minDuration, eurPerMillion: blendedEurPerMillion(t.id) }));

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

// Paliers accessibles au compte ; si le SDK échoue ou n'en retourne aucun, les trois paliers (le serveur reste la source de vérité).
export async function listModels(userId, token) {
  if (isFoundryToken(token)) return FOUNDRY_TIERS;
  const hit = cache.get(userId);
  if (hit && hit.until > Date.now()) return hit.models;

  const available = new Set();
  try {
    for (const m of await accountModels(token)) if (m.policy?.state !== 'disabled') available.add(m.id);
  } catch {
    /* repli sur tous les paliers */
  }
  let tiers = TIERS.filter((t) => available.has(t.id));
  const fromSdk = tiers.length > 0;
  if (!fromSdk) tiers = TIERS;

  const models = tiers.map((t) => ({ id: t.id, name: t.name, minDuration: t.minDuration, eurPerMillion: blendedEurPerMillion(t.id) }));
  cache.set(userId, { models, until: Date.now() + (fromSdk ? TTL_MS : 60_000) });
  return models;
}
