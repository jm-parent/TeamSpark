import { asKey } from './history.mjs';
import { TOP_TIER } from './pricing.mjs';

// Succès par compte : { [id]: date de déblocage }, dans `achievements/{compte}.json` (hors `sessions/` et `drafts/`, donc sans expiration).
export const FLOWS = ['tech', 'general', 'deck', 'tour', 'folder', 'test'];

// Succès que seul le navigateur peut constater ; tout autre identifiant est refusé par la route.
export const CLIENT_IDS = ['glasses-star', 'glasses-sleep', 'improve', 'example', 'feed', 'advice', 'stylist', 'resume', 'download', 'theme', 'extension', 'gauge'];

// Succès gagnés par une génération vidéo réussie.
export function idsForJob(job) {
  if (job.kind !== 'video' || job.status !== 'done') return [];
  const ids = ['first-video'];
  if (FLOWS.includes(job.flow)) ids.push(`hat-${job.flow}`);
  if (job.brief?.model === TOP_TIER) ids.push('hat-dollar');
  if (!job.input?.shots?.length && job.brief?.logoMode !== 'upload') ids.push('glasses-pirate');
  return ids;
}

export function createAchievements(store, { now = Date.now } = {}) {
  const key = (owner) => `achievements/${asKey(owner)}.json`;
  const queues = new Map();

  const read = async (owner) => {
    const buf = await store.get(key(owner));
    if (!buf) return {};
    try {
      const o = JSON.parse(buf.toString('utf8'));
      return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    } catch {
      return {};
    }
  };

  // Lecture-modification-écriture : les écritures d'un même compte s'enchaînent pour ne rien perdre.
  const serialized = (owner, fn) => {
    const run = (queues.get(owner) ?? Promise.resolve()).catch(() => {}).then(fn);
    queues.set(owner, run);
    run.finally(() => queues.get(owner) === run && queues.delete(owner)).catch(() => {});
    return run;
  };

  return {
    get: (owner) => serialized(owner, () => read(owner)),
    // Renvoie les identifiants réellement nouveaux.
    unlock: (owner, ids) =>
      serialized(owner, async () => {
        const have = await read(owner);
        const fresh = [...new Set(ids)].filter((id) => !(id in have));
        if (fresh.length) await store.put(key(owner), Buffer.from(JSON.stringify({ ...have, ...Object.fromEntries(fresh.map((id) => [id, now()])) })));
        return fresh;
      }),
  };
}
