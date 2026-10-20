import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { ContainerClient } from '@azure/storage-blob';
import { unzipSync } from 'fflate';

// Historique des générations : une archive par job dans `{propriétaire}/{job}/`, conservée 7 jours.
// meta.json est écrit en dernier : une session sans meta.json est une sauvegarde interrompue et reste invisible.
export const HISTORY_TTL_MS = 7 * 24 * 3600_000;

const ID = /^[\w-]{1,64}$/;
const safeRel = (p) => typeof p === 'string' && !p.startsWith('/') && !p.includes('\\') && p.split('/').every((s) => s && s !== '.' && s !== '..');
const toRel = (from, to) => relative(from, to).split(sep).join('/');
export const asKey = (v) => {
  const s = String(v);
  if (!ID.test(s)) throw new Error('Identifiant invalide.');
  return s;
};

// Stockage disque (développement, tests, ou conteneur sans blob configuré : alors non persistant).
export const fsStore = (root) => {
  const path = (key) => {
    const p = resolve(root, key);
    if (p !== resolve(root) && !p.startsWith(resolve(root) + sep)) throw new Error('Chemin invalide.');
    return p;
  };
  return {
    async put(key, buf) {
      mkdirSync(dirname(path(key)), { recursive: true });
      writeFileSync(path(key), buf);
    },
    async get(key) {
      const p = path(key);
      return existsSync(p) ? readFileSync(p) : undefined;
    },
    async list(prefix) {
      const dir = path(prefix);
      if (!existsSync(dir)) return [];
      return readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => {
          const full = join(e.parentPath, e.name);
          return { key: toRel(root, full), at: statSync(full).mtimeMs };
        });
    },
    async del(prefix) {
      rmSync(path(prefix), { recursive: true, force: true });
    },
  };
};

// Container Azure Blob, accès par identité managée (rôle « Storage Blob Data Contributor »).
export const blobContainerStore = (url, credential) => {
  const container = new ContainerClient(url, credential);
  const list = async (prefix) => {
    const out = [];
    for await (const b of container.listBlobsFlat({ prefix })) out.push({ key: b.name, at: Number(b.properties.lastModified) });
    return out;
  };
  return {
    put: (key, buf) => container.getBlockBlobClient(key).uploadData(buf),
    async get(key) {
      try {
        return await container.getBlobClient(key).downloadToBuffer();
      } catch (e) {
        if (e.statusCode === 404) return undefined;
        throw e;
      }
    },
    list,
    async del(prefix) {
      for (const { key } of await list(prefix)) await container.deleteBlob(key);
    },
  };
};

export function createHistory(store, { jobDir, now = Date.now, ttlMs = HISTORY_TTL_MS }) {
  const alive = (meta) => now() - meta.savedAt < ttlMs;
  const readMeta = async (owner, id) => {
    const buf = await store.get(`sessions/${owner}/${id}/meta.json`);
    if (!buf) return undefined;
    try {
      const meta = JSON.parse(buf.toString('utf8'));
      return alive(meta) ? meta : undefined;
    } catch {
      return undefined;
    }
  };
  const inFlight = new Map();

  const inputFiles = (job) => [
    ...(job.input?.shots ?? []).map((s) => `docs/screenshots/${s.file}`),
    ...(job.input?.logo ? [`assets/${job.input.logo}`] : []),
  ];

  async function restoreNow(owner, id, meta, dir) {
    const base = `sessions/${owner}/${id}/`;
    mkdirSync(dir, { recursive: true });
    const write = (rel, buf) => {
      const target = join(dir, rel);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, buf);
    };
    for (const { key } of await store.list(`${base}files/`)) {
      const rel = key.slice(`${base}files/`.length);
      if (safeRel(rel)) write(rel, await store.get(key));
    }

    let result = meta.result;
    if (result) {
      const zip = await store.get(`${base}result.zip`);
      const served = {};
      if (zip) {
        write('result.zip', zip);
        const entries = unzipSync(new Uint8Array(zip));
        for (const [name, rel] of Object.entries(result.served ?? {})) {
          const data = entries[name.startsWith('extras/') ? name : `${result.slug}/${name}`];
          if (!data || !safeRel(rel)) continue;
          write(rel, data);
          served[name] = join(dir, rel);
        }
      }
      result = { ...result, served };
    }
    return {
      id: meta.id,
      owner: meta.owner,
      kind: meta.kind,
      engine: meta.engine,
      brief: meta.brief,
      input: meta.input,
      status: meta.status,
      error: meta.error,
      steps: meta.steps,
      log: meta.log,
      usage: meta.usage,
      analysis: meta.analysis,
      durationMs: meta.durationMs,
      result,
      listeners: new Set(),
      createdAt: now(), // le nettoyage du disque local repart de la réouverture
      restored: true,
    };
  }

  return {
    async save(job) {
      const owner = asKey(job.owner);
      const id = asKey(job.id);
      const base = `sessions/${owner}/${id}/`;
      const dir = jobDir(job.id);
      for (const rel of inputFiles(job)) {
        if (safeRel(rel) && existsSync(join(dir, rel))) await store.put(`${base}files/${rel}`, readFileSync(join(dir, rel)));
      }
      let result = job.result;
      if (result) {
        if (existsSync(join(dir, 'result.zip'))) await store.put(`${base}result.zip`, readFileSync(join(dir, 'result.zip')));
        result = { ...result, served: Object.fromEntries(Object.entries(result.served).map(([name, abs]) => [name, toRel(dir, abs)])) };
      }
      const meta = {
        v: 1,
        id: job.id,
        owner: job.owner,
        kind: job.kind,
        status: job.status,
        engine: job.engine,
        brief: job.brief,
        input: job.input,
        steps: job.steps,
        log: job.log,
        usage: job.usage,
        error: job.error,
        analysis: job.analysis,
        result,
        createdAt: job.createdAt,
        startedAt: job.startedAt,
        endedAt: job.endedAt,
        durationMs: job.durationMs,
        savedAt: now(),
      };
      await store.put(`${base}meta.json`, Buffer.from(JSON.stringify(meta)));
    },

    async list(owner) {
      const prefix = `sessions/${asKey(owner)}/`;
      const ids = (await store.list(prefix)).map((e) => e.key.slice(prefix.length).match(/^([\w-]+)\/meta\.json$/)?.[1]).filter(Boolean);
      const metas = await Promise.all(ids.map((id) => readMeta(owner, id)));
      return metas
        .filter(Boolean)
        .sort((a, b) => b.savedAt - a.savedAt)
        .map((m) => ({
          id: m.id,
          kind: m.kind,
          status: m.status,
          title: m.brief?.title ?? '',
          createdAt: m.savedAt,
          expiresAt: m.savedAt + ttlMs,
          partial: Boolean(m.result?.partial),
          hasResult: Boolean(m.result),
          videoSeconds: m.result?.videoSeconds,
          durationMs: m.durationMs,
          costEur: m.usage?.apiEstimate?.eur ?? null,
        }));
    },

    // Recrée un job en lecture seule (dossier de travail inclus) ; undefined si la session n'existe pas, a expiré ou appartient à un autre compte.
    async restore(id, owner) {
      const k = `${asKey(owner)}/${asKey(id)}`;
      const meta = await readMeta(...k.split('/'));
      if (!meta || String(meta.owner) !== String(owner)) return undefined;
      if (!inFlight.has(k)) inFlight.set(k, restoreNow(...k.split('/'), meta, jobDir(id)).finally(() => inFlight.delete(k)));
      return inFlight.get(k);
    },

    async remove(id, owner) {
      await store.del(`sessions/${asKey(owner)}/${asKey(id)}/`);
    },

    // Renomme une archive ; savedAt est conservé pour que le renommage ne prolonge pas la rétention. false si absente, expirée ou d'un autre compte.
    async rename(id, owner, title) {
      const meta = await readMeta(asKey(owner), asKey(id));
      if (!meta || String(meta.owner) !== String(owner)) return false;
      await store.put(`sessions/${asKey(owner)}/${asKey(id)}/meta.json`, Buffer.from(JSON.stringify({ ...meta, brief: { ...meta.brief, title } })));
      return true;
    },

    exists: async (id, owner) => Boolean(await readMeta(asKey(owner), asKey(id))),

    // Supprime les sessions plus vieilles que la rétention (la règle de cycle de vie Azure fait de même côté stockage).
    async purge() {
      const oldest = new Map();
      for (const { key, at } of await store.list('sessions/')) {
        const session = key.split('/').slice(0, 3).join('/');
        oldest.set(session, Math.min(at, oldest.get(session) ?? Infinity));
      }
      for (const [session, at] of oldest) if (now() - at >= ttlMs) await store.del(`${session}/`);
    },
  };
}
