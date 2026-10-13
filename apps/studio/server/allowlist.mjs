import { BlockBlobClient } from '@azure/storage-blob';

// Logins GitHub autorisés à utiliser Foundry. Stockés en JSON dans un blob (le disque du conteneur est éphémère).
const LOGIN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const TTL_MS = 30_000;

export const normalizeLogin = (v) => {
  const s = String(v ?? '').trim().toLowerCase();
  return LOGIN.test(s) ? s : undefined;
};

export const parseLogins = (csv) => String(csv ?? '').split(',').map(normalizeLogin).filter(Boolean);

// Sans blob configuré (développement local) : liste en mémoire, initialisée par FOUNDRY_ALLOWED_LOGINS.
export const memoryStore = (seed = []) => {
  let list = [...seed];
  return { read: async () => [...list], write: async (next) => void (list = [...next]) };
};

export const blobStore = (url, credential) => {
  const blob = new BlockBlobClient(url, credential);
  return {
    async read() {
      try {
        return JSON.parse((await blob.downloadToBuffer()).toString('utf8')).logins ?? [];
      } catch (e) {
        if (e.statusCode === 404) return [];
        throw e;
      }
    },
    async write(logins) {
      const body = JSON.stringify({ logins });
      await blob.upload(body, Buffer.byteLength(body), { blobHTTPHeaders: { blobContentType: 'application/json' } });
    },
  };
};

export function createAllowlist(store, ttlMs = TTL_MS) {
  let cache;
  let until = 0;
  const remember = (logins) => ((cache = new Set(logins)), (until = Date.now() + ttlMs), cache);

  return {
    // Erreur de lecture : on garde la dernière liste connue, sinon personne n'est autorisé (jamais d'ouverture par défaut).
    async has(login) {
      if (!cache || until <= Date.now()) await store.read().then(remember, () => {});
      return Boolean(cache?.has(normalizeLogin(login)));
    },
    async list() {
      return [...remember(await store.read())].sort();
    },
    // ponytail: lecture puis écriture sans ETag ; un seul administrateur, deux écritures simultanées sont improbables.
    async add(login) {
      const v = normalizeLogin(login);
      if (!v) throw new Error('Login GitHub invalide.');
      const next = new Set(await store.read());
      next.add(v);
      await store.write([...next].sort());
      return [...remember(next)].sort();
    },
    async remove(login) {
      const next = new Set(await store.read());
      next.delete(normalizeLogin(login));
      await store.write([...next].sort());
      return [...remember(next)].sort();
    },
  };
}
