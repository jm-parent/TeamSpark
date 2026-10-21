// Demandes d'accès à la bêta de StoryBoard : une demande par compte, access/{compte}.json.
import { createBackend } from './usage.mjs';

export const MESSAGE_MAX = 500;
const SAFE_ID = /^[\w-]{1,64}$/;
// ponytail: cache par instance ; une révocation met jusqu'à 30 s à prendre effet sur les autres instances. Lecture directe si ce délai gêne.
const ALLOWED_TTL_MS = 30_000;

const keyOf = (account) => {
  const s = String(account);
  if (!SAFE_ID.test(s)) throw new Error('Identifiant invalide.');
  return `access/${s}.json`;
};

export function createAccessStore({ url, dir, now = () => Date.now() }) {
  const backend = createBackend({ url, dir });
  const allowedCache = new Map();
  const read = async (account) => {
    const text = await backend.get(keyOf(account));
    return text ? JSON.parse(text) : null;
  };
  return {
    get: read,
    async create({ account, login, name }, message) {
      const record = { account, login, name: name ?? null, message, requestedAt: new Date(now()).toISOString() };
      await backend.put(keyOf(account), JSON.stringify(record));
      return record;
    },
    // Ajoute ou retire un compte de la liste blanche, à partir de sa demande. Null si la demande n'existe pas.
    async setApproved(account, approved) {
      const record = await read(account);
      if (!record) return null;
      const updated = { ...record, approved, approvedAt: approved ? new Date(now()).toISOString() : null };
      await backend.put(keyOf(account), JSON.stringify(updated));
      allowedCache.delete(String(account));
      return updated;
    },
    async isAllowed(account) {
      const key = String(account);
      const hit = allowedCache.get(key);
      if (hit && now() - hit.at < ALLOWED_TTL_MS) return hit.value;
      const value = (await read(account))?.approved === true;
      allowedCache.set(key, { value, at: now() });
      return value;
    },
    async all() {
      const texts = await Promise.all((await backend.list('access/')).map((k) => backend.get(k)));
      return texts
        .filter(Boolean)
        .map((t) => JSON.parse(t))
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    },
  };
}
