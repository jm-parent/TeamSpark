import { isHttpUrl } from './protocol.js';

export const LIMITS = { durationMs: 30 * 60_000, events: 5000, shots: 60, shotBytes: 90_000_000 };

// Origine + chemin seulement : requêtes et fragments d'URL portent souvent des jetons.
export const bareUrl = (url) => {
  const u = new URL(url);
  return u.origin + u.pathname;
};

const TYPES = new Set(['navigate', 'click', 'input', 'submit', 'scroll', 'mark']);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

// Ce que le script d'enregistrement envoie est borné ici ; le serveur valide de nouveau, mais un seul événement refusé ferait refuser tout le journal.
export function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object' || !TYPES.has(raw.type)) return undefined;
  const e = { type: raw.type };
  if (raw.type === 'navigate') {
    if (typeof raw.url !== 'string' || !isHttpUrl(raw.url)) return undefined;
    e.url = text(bareUrl(raw.url), 2000);
    e.title = text(raw.title, 200);
  } else if (raw.type === 'click') {
    e.target = { role: text(raw.target?.role, 40), text: text(raw.target?.text, 200) };
    if (typeof raw.url === 'string' && isHttpUrl(raw.url)) e.url = text(bareUrl(raw.url), 2000);
  } else if (raw.type === 'input') {
    e.field = { label: text(raw.field?.label, 200), kind: text(raw.field?.kind, 40) };
    if (raw.masked === true || text(raw.field?.kind, 40).toLowerCase() === 'password') e.masked = true;
    else e.value = text(raw.value, 500);
  } else if (raw.type === 'mark') {
    e.note = text(raw.note, 500);
  }
  return e;
}

export const createJournal = (target, now) => ({ target: bareUrl(target), startedAt: now, events: [], shots: [], bytes: 0 });
export const elapsed = (j, now) => Math.max(0, Math.floor(now - j.startedAt));
export const isFull = (j, now) => j.events.length >= LIMITS.events || elapsed(j, now) >= LIMITS.durationMs;

export function addEvent(j, event, now) {
  if (!event || !TYPES.has(event.type) || isFull(j, now)) return undefined;
  const e = { ...event, t: Math.max(j.events.at(-1)?.t ?? 0, elapsed(j, now)) };
  j.events.push(e);
  return e;
}

export const shotsFull = (j) => j.shots.length >= LIMITS.shots || j.bytes >= LIMITS.shotBytes;

export function addShot(j, { url, ext, data }, now) {
  const size = data.size ?? data.byteLength;
  if (!isHttpUrl(url) || shotsFull(j) || j.bytes + size > LIMITS.shotBytes || elapsed(j, now) > LIMITS.durationMs) return undefined;
  const id = `s${String(j.shots.length + 1).padStart(2, '0')}`;
  j.bytes += size;
  j.shots.push({ id, t: elapsed(j, now), url: bareUrl(url), file: `${id}.${ext}`, data });
  const last = j.events.at(-1);
  if (last && !last.shot) last.shot = id;
  return id;
}

export function finalize(j, now) {
  const start = Math.floor(j.startedAt);
  const end = Math.max(start, Math.min(Math.floor(now), start + LIMITS.durationMs));
  return {
    journal: {
      version: 1,
      startedAt: new Date(start).toISOString(),
      endedAt: new Date(end).toISOString(),
      target: j.target,
      events: j.events,
      shots: j.shots.map(({ id, t, url, file }) => ({ id, t, url, file })),
    },
    files: j.shots.map((s) => ({ name: s.file, data: s.data })),
  };
}