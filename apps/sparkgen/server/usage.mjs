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

// Durées en millisecondes. `timings` : durée cumulée par étape (« plan », « scene-3 »), sans étape en échec.
const durationOf = (v) => (Number.isFinite(v) && v >= 0 ? Math.round(v) : null);
export function buildRecord({ id, account, login, kind, status, scenes = 0, events, durationMs = null, timings = {}, endedAt = new Date().toISOString() }) {
  const steps = Object.fromEntries(Object.entries(timings).map(([k, v]) => [k, durationOf(v)]).filter(([, v]) => v !== null));
  return { v: 1, id, account, login, kind, status, endedAt, scenes, durationMs: durationOf(durationMs), timings: steps, usage: summarizeUsage(events) };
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

// Moyennes de la page admin. Chaque carte agrège des unités mesurées : une génération (amélioration, script, storyboard) ou une scène (maquette).
// Une unité sans l'étape concernée garde son coût mais ne compte pas dans la moyenne de temps. `series` : une valeur par génération, les plus récentes.
const SERIES_POINTS = 30;
const mean = (values) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);
// Entrée triée. Médiane = moyenne des deux valeurs centrales ; p90 = rang le plus proche.
const median = (sorted) => {
  if (!sorted.length) return null;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const p90 = (sorted) => (sorted.length ? sorted[Math.ceil(0.9 * sorted.length) - 1] : null);
// Durées seules, sans coût : moyenne, médiane, p90 et nombre de mesures.
const timeOf = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return { ms: mean(values), msMedian: median(sorted), msP90: p90(sorted), samples: values.length };
};

function metricOf(units) {
  const aiu = units.map((u) => u.aiu);
  const timed = units.filter((u) => u.ms !== null).map((u) => u.ms);
  const sortedMs = [...timed].sort((a, b) => a - b);
  const byGeneration = new Map();
  for (const u of units) byGeneration.set(u.id, [...(byGeneration.get(u.id) ?? []), u]);
  const series = [...byGeneration.values()]
    .map((us) => ({
      endedAt: us[0].endedAt,
      aiu: mean(us.map((u) => u.aiu)),
      ms: mean(us.filter((u) => u.ms !== null).map((u) => u.ms)),
    }))
    .sort((a, b) => a.endedAt.localeCompare(b.endedAt))
    .slice(-SERIES_POINTS);
  return {
    aiu: mean(aiu),
    ms: mean(timed),
    msMedian: median(sortedMs),
    msP90: p90(sortedMs),
    samples: units.length,
    timed: timed.length,
    min: aiu.length ? Math.min(...aiu) : null,
    max: aiu.length ? Math.max(...aiu) : null,
    series,
  };
}

// scenes : coût moyen par numéro de scène (une barre par scène), pondéré par le nombre d'appels.
export function averagesOf(records) {
  const generations = (kind) => records.filter((r) => r.kind === kind);
  const improves = generations('improve').map((r) => ({ id: r.id, endedAt: r.endedAt, aiu: r.usage.aiu, ms: r.durationMs ?? null }));
  const plans = generations('storyboard')
    .filter((r) => r.usage.byStep.plan)
    .map((r) => ({ id: r.id, endedAt: r.endedAt, aiu: r.usage.byStep.plan.aiu, ms: r.timings?.plan ?? null }));
  const jobs = generations('storyboard')
    .filter((r) => r.status === 'done')
    .map((r) => ({ id: r.id, endedAt: r.endedAt, aiu: r.usage.aiu, ms: r.durationMs ?? null }));
  const maquettes = [...generations('storyboard'), ...generations('maquette')].flatMap((r) =>
    Object.entries(r.usage.byScene ?? {}).map(([scene, s]) => ({
      id: r.id,
      endedAt: r.endedAt,
      aiu: s.aiu / s.calls,
      ms: r.timings?.[`scene-${scene}`] ?? null,
    })),
  );

  const scenes = new Map();
  for (const r of records) {
    for (const [n, s] of Object.entries(r.usage.byScene ?? {})) {
      const acc = scenes.get(n) ?? { aiu: 0, samples: 0 };
      acc.aiu += s.aiu;
      acc.samples += s.calls;
      scenes.set(n, acc);
    }
  }
  const storyboards = generations('storyboard');
  // Durée de chaque séquence interactive rendue (« segment-N ») : même dans un storyboard en échec, le temps est dépensé.
  const sequenceMs = generations('interactive').flatMap((r) =>
    Object.entries(r.timings ?? {})
      .filter(([k]) => k.startsWith('segment-'))
      .map(([, v]) => v),
  );
  // Répartition du nombre de scènes prévu par storyboard ; 0 = plan échoué, exclu.
  const planned = new Map();
  for (const r of storyboards) if (r.scenes > 0) planned.set(r.scenes, (planned.get(r.scenes) ?? 0) + 1);
  const timedJobs = storyboards.filter((r) => r.status === 'done' && r.durationMs != null);
  const sceneMs = (timings = {}) => Object.entries(timings).filter(([k]) => k.startsWith('scene-')).reduce((s, [, v]) => s + v, 0);
  return {
    improve: metricOf(improves),
    creation: metricOf(plans),
    storyboard: metricOf(jobs),
    maquette: metricOf(maquettes),
    sequence: timeOf(sequenceMs),
    scenes: [...scenes]
      .map(([scene, { aiu, samples }]) => ({ scene: Number(scene), aiu: aiu / samples, samples }))
      .sort((a, b) => a.scene - b.scene),
    storyboardRuns: { total: storyboards.length, done: storyboards.filter((r) => r.status === 'done').length },
    plannedScenes: [...planned].map(([scenes, count]) => ({ scenes, count })).sort((a, b) => a.scenes - b.scenes),
    daily: dailyOf(storyboards),
    // Temps moyen par storyboard réussi : plan, puis somme des scènes.
    breakdown: {
      plan: mean(timedJobs.map((r) => r.timings?.plan ?? 0)),
      scenes: mean(timedJobs.map((r) => sceneMs(r.timings))),
    },
  };
}

// Générations par jour (UTC) ; les jours sans activité sont absents, le client complète la fenêtre.
function dailyOf(records) {
  const days = new Map();
  for (const r of records) {
    const day = r.endedAt.slice(0, 10);
    const d = days.get(day) ?? { day, n: 0, done: 0 };
    d.n++;
    if (r.status === 'done') d.done++;
    days.set(day, d);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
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

// Sans `url`, le disque sert (développement, tests).
export function createBackend({ url, dir }) {
  return url ? blobBackend(url) : fsBackend(dir);
}

// Une archive par génération : usage/{compte}/{job}.json.
// Rétention : les archives plus vieilles que RETENTION_DAYS sont supprimées à la lecture, et un balayage complet tourne au plus une fois par jour à l'écriture.
export function createUsageStore({ url, dir, now = () => Date.now() }) {
  const backend = createBackend({ url, dir });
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
