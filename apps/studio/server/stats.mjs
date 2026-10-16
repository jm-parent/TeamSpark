// Statistiques de génération pour l'administrateur : un enregistrement anonyme par job (paramètres, durées, tokens),
// conservé un an, indépendant de l'historique de l'utilisateur (sa suppression ou l'expiration à 7 jours n'y touchent pas).
// Aucun texte saisi (titre, description…) ni identifiant de compte n'y figure.
import { TIERS } from './pricing.mjs';

export const STATS_TTL_MS = 365 * 24 * 3600_000;

const total = (u) => u?.totalTokens ?? null;

export function toRecord(job, { zipBytes = null } = {}) {
  const { brief = {}, input, usage, result } = job;
  const stepMs = (s) => (s.startedAt && s.endedAt ? s.endedAt - s.startedAt : null);
  return {
    v: 1,
    id: job.id,
    at: job.endedAt,
    kind: job.kind,
    status: job.status,
    partial: Boolean(result?.partial),
    engine: job.engine,
    model: brief.model ?? '',
    duration: brief.duration ?? null,
    language: brief.language ?? null,
    logoMode: brief.logoMode ?? null,
    imageUsage: brief.imageUsage ?? null,
    screens: input?.shots?.length ?? 0,
    repoContextChars: input?.repoContext?.length ?? 0,
    hasFocus: Boolean(brief.focus),
    totalMs: job.durationMs ?? null,
    queueMs: job.startedAt ? job.startedAt - job.createdAt : null,
    steps: job.steps.map((s) => ({
      id: s.id,
      ms: stepMs(s),
      calls: s.usage?.calls ?? 0,
      inputTokens: s.usage?.inputTokens ?? 0,
      outputTokens: s.usage?.outputTokens ?? 0,
      aiu: s.usage?.aiu?.value ?? null,
    })),
    calls: usage?.calls ?? 0,
    inputTokens: usage?.inputTokens ?? null,
    outputTokens: usage?.outputTokens ?? null,
    totalTokens: total(usage),
    aiu: usage?.aiu?.value ?? null,
    eur: usage?.apiEstimate?.eur ?? null,
    videoSeconds: result?.videoSeconds ?? null,
    videoBytes: result?.files?.find((f) => f.kind === 'video')?.size ?? null,
    zipBytes,
    warnings: result?.warnings?.length ?? 0,
  };
}

const nums = (rs, pick) => rs.map(pick).filter((v) => Number.isFinite(v));
const avg = (vs) => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);
const quantile = (vs, q) => {
  if (!vs.length) return null;
  const s = [...vs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
};

// Valeur rapportée à 20 s de vidéo demandée ; NaN (ignoré par les moyennes) si la durée ou la valeur manque.
const per20s = (r, v) => (r.duration && v != null ? v / (r.duration / 20) : NaN);
const stepPer20s = (done, id) => avg(nums(done.flatMap((r) => r.steps.filter((s) => s.id === id).map((s) => per20s(r, s.ms))), (v) => v));

// Moyennes calculées sur les générations réussies uniquement ; le taux de réussite porte sur toutes.
export function stat(records) {
  const done = records.filter((r) => r.status === 'done');
  const ms = nums(done, (r) => r.totalMs);
  const stepIds = [...new Set(done.flatMap((r) => r.steps.map((s) => s.id)))];
  const per = (id, pick) => avg(nums(done.flatMap((r) => r.steps.filter((s) => s.id === id)), pick));
  return {
    n: records.length,
    done: done.length,
    successRate: records.length ? done.length / records.length : null,
    ms: { avg: avg(ms), median: quantile(ms, 0.5), p90: quantile(ms, 0.9) },
    queueMs: avg(nums(done, (r) => r.queueMs)),
    steps: stepIds.map((id) => ({ id, ms: per(id, (s) => s.ms), inputTokens: per(id, (s) => s.inputTokens), outputTokens: per(id, (s) => s.outputTokens) })),
    inputTokens: avg(nums(done, (r) => r.inputTokens)),
    outputTokens: avg(nums(done, (r) => r.outputTokens)),
    totalTokens: avg(nums(done, (r) => r.totalTokens)),
    // Comparable à ESTIMATE.tokensPer20s (pricing.mjs).
    tokensPer20s: avg(nums(done, (r) => per20s(r, r.totalTokens))),
    inputPer20s: avg(nums(done, (r) => per20s(r, r.inputTokens))),
    outputPer20s: avg(nums(done, (r) => per20s(r, r.outputTokens))),
    eurPer20s: avg(nums(done, (r) => per20s(r, r.eur))),
    // Durées d'étapes ramenées à 20 s de vidéo.
    render20s: stepPer20s(done, 'video-render'),
    compose20s: stepPer20s(done, 'video-compose'),
    aiu: avg(nums(done, (r) => r.aiu)),
    eur: avg(nums(done, (r) => r.eur)),
    videoSeconds: avg(nums(done, (r) => r.videoSeconds)),
    videoBytes: avg(nums(done, (r) => r.videoBytes)),
    zipBytes: avg(nums(done, (r) => r.zipBytes)),
  };
}

const bucket = (v, edges, labels) => {
  const i = edges.findIndex((e) => v < e);
  return labels[i < 0 ? edges.length : i];
};
export const DIMENSIONS = {
  model: (r) => r.model || '(défaut)',
  duration: (r) => (r.duration == null ? '?' : `${r.duration} s`),
  logoMode: (r) => r.logoMode ?? '?',
  language: (r) => r.language ?? '?',
  engine: (r) => r.engine ?? '?',
  imageUsage: (r) => (r.imageUsage == null ? '?' : String(r.imageUsage)),
  screens: (r) => bucket(r.screens, [1, 6, 11], ['0', '1-5', '6-10', '11+']),
  context: (r) => bucket(r.repoContextChars, [1, 5_000, 20_000], ['aucun', '< 5 ko', '5-20 ko', '≥ 20 ko']),
};

// Activité par jour (UTC) : générations lancées, réussies, coût estimé cumulé.
export function daily(records) {
  const days = new Map();
  for (const r of records) {
    const day = new Date(r.at).toISOString().slice(0, 10);
    const d = days.get(day) ?? { day, n: 0, done: 0, eur: 0 };
    d.n++;
    if (r.status === 'done') (d.done++, (d.eur += r.eur ?? 0));
    days.set(day, d);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export function aggregate(records, { kind = 'video' } = {}) {
  const rs = records.filter((r) => r.kind === kind);
  // Les trois « modèles de coût » proposés, toujours présents et dans l'ordre, même sans donnée.
  const tiers = TIERS.map((t, i) => ({ id: t.id, name: t.name, level: i + 1, ...stat(rs.filter((r) => r.model === t.id)) }));
  const dimensions = {};
  for (const [name, key] of Object.entries(DIMENSIONS)) {
    const groups = new Map();
    for (const r of rs) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
    dimensions[name] = [...groups]
      .map(([k, g]) => ({ key: k, ...stat(g) }))
      .sort((a, b) => String(a.key).localeCompare(String(b.key), 'fr', { numeric: true }));
  }
  return { kind, overall: stat(rs), tiers, daily: daily(rs), dimensions };
}

const cell = (v) => (v == null ? '' : /[;"\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));

// Séparateur « ; » et BOM : s'ouvre directement dans Excel en français.
export function toCsv(records) {
  const stepIds = [...new Set(records.flatMap((r) => r.steps.map((s) => s.id)))];
  const base = ['id', 'date', 'kind', 'status', 'partial', 'engine', 'model', 'duration', 'language', 'logoMode', 'imageUsage', 'screens', 'repoContextChars', 'hasFocus', 'totalMs', 'queueMs', 'calls', 'inputTokens', 'outputTokens', 'totalTokens', 'aiu', 'eur', 'videoSeconds', 'videoBytes', 'zipBytes', 'warnings'];
  const header = [...base, ...stepIds.flatMap((id) => [`ms_${id}`, `inputTokens_${id}`, `outputTokens_${id}`])];
  const rows = [...records]
    .sort((a, b) => a.at - b.at)
    .map((r) => [
      ...base.map((c) => (c === 'date' ? new Date(r.at).toISOString() : r[c])),
      ...stepIds.flatMap((id) => {
        const s = r.steps.find((x) => x.id === id);
        return [s?.ms, s?.inputTokens, s?.outputTokens];
      }),
    ]);
  return '\uFEFF' + [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n') + '\r\n';
}

export function createStats(store, { now = Date.now } = {}) {
  const cache = new Map(); // les enregistrements sont immuables
  const load = async (key) => {
    if (!cache.has(key)) {
      const buf = await store.get(key);
      try {
        cache.set(key, buf ? JSON.parse(buf.toString('utf8')) : null);
      } catch {
        cache.set(key, null);
      }
    }
    return cache.get(key);
  };

  return {
    async record(job, extra) {
      const r = toRecord(job, extra);
      await store.put(`stats/${r.id}.json`, Buffer.from(JSON.stringify(r)));
    },

    // ponytail: une lecture par enregistrement (mises en cache) ; au-delà de quelques milliers, passer à un cumul mensuel.
    async list({ days = 30 } = {}) {
      const since = now() - days * 24 * 3600_000;
      const entries = (await store.list('stats/')).filter((e) => e.key.endsWith('.json'));
      const records = [];
      for (let i = 0; i < entries.length; i += 16) records.push(...(await Promise.all(entries.slice(i, i + 16).map((e) => load(e.key)))));
      return records.filter((r) => r && r.at >= since);
    },

    async purge() {
      for (const { key, at } of await store.list('stats/')) {
        if (now() - at >= STATS_TTL_MS) (await store.del(key), cache.delete(key));
      }
    },
  };
}
