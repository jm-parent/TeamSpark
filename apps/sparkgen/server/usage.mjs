// Consommation IA de StoryBoard : résumé par étape (plan, scène, amélioration) et une archive par génération.
// Les montants sont en AIU (crédits Copilot), sans estimation en euros.
import { DefaultAzureCredential } from '@azure/identity';
import { ContainerClient } from '@azure/storage-blob';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const NANO_AIU_PER_AIU = 1_000_000_000;
const SAFE_ID = /^[\w-]{1,64}$/;
// Au-delà, les archives sont supprimées à l'écriture suivante.
export const RETENTION_DAYS = 30;
const count = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
const safeId = (v) => {
  const s = String(v);
  if (!SAFE_ID.test(s)) throw new Error('Identifiant invalide.');
  return s;
};

// « scene-3 » est compté dans « scene » : les étapes se lisent par nature, le détail reste dans `calls` et `byScene`.
const stepKind = (step) => String(step ?? 'ask').replace(/-\d+$/, '');
const sceneNumber = (step) => {
  const m = /-(\d+)$/.exec(String(step ?? ''));
  return m ? Number(m[1]) : null;
};

// events : { step, inputTokens, outputTokens, totalNanoAiu }, un par appel facturé.
export function summarizeUsage(events) {
  const total = { calls: 0, aiuCalls: 0, inputTokens: 0, outputTokens: 0, nanoAiu: 0 };
  const byStep = {};
  const byScene = {};
  for (const event of events) {
    const input = count(event.inputTokens);
    const output = count(event.outputTokens);
    const aiu = count(event.totalNanoAiu);
    const aiuKnown = Number.isSafeInteger(event.totalNanoAiu) && event.totalNanoAiu >= 0;
    const kind = stepKind(event.step);
    byStep[kind] ??= { calls: 0, inputTokens: 0, outputTokens: 0, nanoAiu: 0 };
    for (const bucket of [total, byStep[kind]]) {
      bucket.calls++;
      bucket.inputTokens += input;
      bucket.outputTokens += output;
      bucket.nanoAiu += aiu;
    }
    const scene = sceneNumber(event.step);
    if (scene !== null) {
      byScene[scene] ??= { calls: 0, nanoAiu: 0 };
      byScene[scene].calls++;
      byScene[scene].nanoAiu += aiu;
    }
    if (aiuKnown) total.aiuCalls++;
  }
  const toAiu = ({ nanoAiu, ...rest }) => ({ ...rest, aiu: nanoAiu / NANO_AIU_PER_AIU });
  return {
    ...toAiu(total),
    byStep: Object.fromEntries(Object.entries(byStep).map(([k, v]) => [k, toAiu(v)])),
    byScene: Object.fromEntries(Object.entries(byScene).map(([k, v]) => [k, toAiu(v)])),
  };
}

export function buildRecord({ id, account, login, kind, status, scenes = 0, events, endedAt = new Date().toISOString() }) {
  return { v: 1, id, account, login, kind, status, endedAt, scenes, usage: summarizeUsage(events) };
}

export function totalsOf(records) {
  return records.reduce(
    (t, r) => ({
      generations: t.generations + 1,
      calls: t.calls + r.usage.calls,
      inputTokens: t.inputTokens + r.usage.inputTokens,
      outputTokens: t.outputTokens + r.usage.outputTokens,
      aiu: t.aiu + r.usage.aiu,
    }),
    { generations: 0, calls: 0, inputTokens: 0, outputTokens: 0, aiu: 0 },
  );
}

export function byLogin(records) {
  const groups = new Map();
  for (const r of records) {
    const login = r.login ?? '(inconnu)';
    groups.set(login, [...(groups.get(login) ?? []), r]);
  }
  return [...groups].map(([login, rs]) => ({ login, ...totalsOf(rs) })).sort((a, b) => b.aiu - a.aiu);
}

// Moyennes de la page admin. Une génération sans l'étape concernée ne compte pas dans sa moyenne.
// scenes : coût moyen par numéro de scène (une barre par scène), pondéré par le nombre d'appels.
export function averagesOf(records) {
  const sumOf = (rs, pick) => rs.reduce((s, r) => s + pick(r), 0);
  const mean = (sum, n) => (n ? sum / n : null);
  const improves = records.filter((r) => r.kind === 'improve');
  const plans = records.filter((r) => r.kind === 'storyboard' && r.usage.byStep.plan);
  const scenes = new Map();
  for (const r of records) {
    for (const [n, s] of Object.entries(r.usage.byScene ?? {})) {
      const acc = scenes.get(n) ?? { aiu: 0, samples: 0 };
      acc.aiu += s.aiu;
      acc.samples += s.calls;
      scenes.set(n, acc);
    }
  }
  return {
    improve: { aiu: mean(sumOf(improves, (r) => r.usage.aiu), improves.length), samples: improves.length },
    creation: { aiu: mean(sumOf(plans, (r) => r.usage.byStep.plan.aiu), plans.length), samples: plans.length },
    scenes: [...scenes]
      .map(([scene, { aiu, samples }]) => ({ scene: Number(scene), aiu: aiu / samples, samples }))
      .sort((a, b) => a.scene - b.scene),
  };
}

const CSV_HEADER = ['date', 'login', 'type', 'statut', 'scenes', 'appels', 'jetons_entree', 'jetons_sortie', 'aiu'];
const csvCell = (v) => {
  const s = String(v ?? '');
  return /[";\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
// Séparateur « ; » et décimale « , » : le fichier s'ouvre directement dans Excel en français.
export function toCsv(records) {
  const rows = records.map((r) => [
    r.endedAt,
    r.login,
    r.kind,
    r.status,
    r.scenes,
    r.usage.calls,
    r.usage.inputTokens,
    r.usage.outputTokens,
    r.usage.aiu.toFixed(4).replace('.', ','),
  ]);
  return [CSV_HEADER, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

// Deux backends au même contrat : put / get / list (clés préfixées), pour Azure Blob ou le disque.
function fsBackend(root) {
  const full = (key) => {
    const p = resolve(root, key);
    if (!p.startsWith(resolve(root) + sep)) throw new Error('Chemin invalide.');
    return p;
  };
  return {
    async put(key, text) {
      mkdirSync(dirname(full(key)), { recursive: true });
      writeFileSync(full(key), text);
    },
    async get(key) {
      const p = full(key);
      return existsSync(p) ? readFileSync(p, 'utf8') : undefined;
    },
    async del(key) {
      rmSync(full(key), { force: true });
    },
    async list(prefix) {
      const dir = full(prefix);
      if (!existsSync(dir)) return [];
      return readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => relative(resolve(root), join(e.parentPath, e.name)).split(sep).join('/'));
    },
  };
}

// Container Azure Blob, accès par identité managée (rôle « Storage Blob Data Contributor »).
function blobBackend(url) {
  const container = new ContainerClient(url, new DefaultAzureCredential());
  return {
    put: (key, text) => container.getBlockBlobClient(key).uploadData(Buffer.from(text)),
    async get(key) {
      try {
        return (await container.getBlobClient(key).downloadToBuffer()).toString('utf8');
      } catch (e) {
        if (e.statusCode === 404) return undefined;
        throw e;
      }
    },
    del: (key) => container.getBlobClient(key).deleteIfExists(),
    async list(prefix) {
      const keys = [];
      for await (const b of container.listBlobsFlat({ prefix })) keys.push(b.name);
      return keys;
    },
  };
}

const DAY_MS = 86_400_000;

// Une archive par génération : usage/{compte}/{job}.json. Sans `url`, le disque sert (développement, tests).
// Rétention : les archives plus vieilles que RETENTION_DAYS sont supprimées à la lecture, et un balayage complet tourne au plus une fois par jour à l'écriture.
export function createUsageStore({ url, dir, now = () => Date.now() }) {
  const backend = url ? blobBackend(url) : fsBackend(dir);
  let lastSweep = 0;
  const readAll = async (keys) => {
    const cutoff = new Date(now() - RETENTION_DAYS * DAY_MS).toISOString();
    const texts = await Promise.all(keys.map((k) => backend.get(k).then((text) => [k, text])));
    const records = [];
    const expired = [];
    for (const [key, text] of texts) {
      if (!text) continue;
      const record = JSON.parse(text);
      if (record.endedAt < cutoff) expired.push(key);
      else records.push(record);
    }
    await Promise.all(expired.map((k) => backend.del(k)));
    return records;
  };
  return {
    async archive(record) {
      await backend.put(`usage/${safeId(record.account)}/${safeId(record.id)}.json`, JSON.stringify(record));
      if (now() - lastSweep >= DAY_MS) {
        lastSweep = now();
        await readAll(await backend.list('usage/'));
      }
    },
    forAccount: async (account) => readAll(await backend.list(`usage/${safeId(account)}/`)),
    all: async () => readAll(await backend.list('usage/')),
  };
}
