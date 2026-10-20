// Traduit les traces Playwright en journal de visite (format v1 attendu par apps/studio/server/tour.mjs).
const MAX_EVENTS = 5000;
const MAX_MS = 30 * 60_000;
const RANK = { mark: 0, navigate: 1, click: 1, input: 1 };

function unquote(s) {
  try {
    return JSON.parse(`"${s}"`);
  } catch {
    return s;
  }
}

export function parseSelector(selector = '') {
  const role = selector.match(/^internal:role=([\w-]+)(?:\[name="((?:[^"\\]|\\.)*)"[is]?\])?/);
  if (role) return { role: role[1], text: unquote(role[2] ?? '') };
  const text = selector.match(/^internal:(?:text|label)="((?:[^"\\]|\\.)*)"[is]?/);
  if (text) return { role: '', text: unquote(text[1]) };
  return { role: '', text: selector.slice(0, 200) };
}

function httpOrNull(value, base) {
  try {
    const url = new URL(value, base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

// Une liste d'éléments datés, dans l'ordre, pour un test : navigations, clics, saisies, étapes.
function itemsOf(trace, baseUrl) {
  const items = [];
  let current = baseUrl;
  for (const a of trace.actions) {
    if (a.method === 'goto') {
      const url = httpOrNull(a.params.url, current);
      if (!url) continue;
      items.push({ kind: 'navigate', at: a.startTime, end: a.endTime, url });
      current = url;
    } else if (a.method === 'click') {
      const after = httpOrNull(a.urlAfter, current) ?? current;
      items.push({ kind: 'click', at: a.startTime, end: a.endTime, url: current, target: parseSelector(a.params.selector) });
      if (after !== current) items.push({ kind: 'navigate', at: a.endTime, end: a.endTime, url: after });
      current = after;
    } else if (a.method === 'fill') {
      items.push({ kind: 'input', at: a.startTime, end: a.endTime, url: current, label: parseSelector(a.params.selector).text });
    }
  }
  for (const s of trace.steps) items.push({ kind: 'mark', at: s.startTime, end: s.startTime, note: s.title });
  return items.sort((x, y) => x.at - y.at || RANK[x.kind] - RANK[y.kind]);
}

// URL de la page à la fin d'un test (utile pour détecter une page de connexion).
export function pageUrlAtEnd(trace, baseUrl) {
  const items = itemsOf(trace, baseUrl);
  const last = items.filter((i) => i.url).at(-1);
  return last?.url ?? baseUrl;
}

// traces : une entrée par test, dans l'ordre d'exécution. Lève une erreur si le parcours dépasse les limites.
export function buildJournal({ traces, baseUrl, startedAt, maxShots = 60, shotBytes = 2_000_000 }) {
  const events = [];
  const candidates = [];
  let offset = 0;

  traces.forEach((trace) => {
    const items = itemsOf(trace, baseUrl);
    if (!items.length) return;
    const base = Math.min(items[0].at, trace.frames[0]?.timestamp ?? Infinity);
    const rel = (ms) => Math.max(0, Math.round(ms - base));
    let span = 0;

    for (const it of items) {
      const t = offset + rel(it.at);
      span = Math.max(span, rel(it.end));
      let ev;
      if (it.kind === 'navigate') ev = { t, type: 'navigate', url: it.url, title: '' };
      else if (it.kind === 'click') ev = { t, type: 'click', target: it.target, url: it.url };
      else if (it.kind === 'input') ev = { t, type: 'input', field: { label: it.label, kind: 'text' }, masked: true };
      else ev = { t, type: 'mark', note: it.note };
      events.push(ev);
      if (it.kind === 'navigate' || it.kind === 'click') candidates.push({ ev, end: it.end, trace, base });
    }
    offset += span + 1000;
  });

  const picks = candidates
    .map((c) => {
      const frame = c.trace.frames.find((f) => f.timestamp >= c.end) ?? c.trace.frames.at(-1);
      return frame ? { ...c, frame } : null;
    })
    .filter(Boolean);
  const unique = new Map();
  for (const p of picks) if (!unique.has(p.frame.file)) unique.set(p.frame.file, p);
  const sampled = [...unique.values()];
  const step = Math.max(1, Math.ceil(sampled.length / maxShots));

  const shots = [];
  const files = new Map();
  sampled.forEach((p, i) => {
    if (i % step !== 0) return;
    const buf = p.trace.read(p.frame.file);
    if (!buf || buf.length > shotBytes) return;
    const id = `s${shots.length + 1}`;
    const file = `${id}.jpg`;
    p.ev.shot = id;
    shots.push({ id, t: p.ev.t, url: p.ev.url, file });
    files.set(file, Buffer.from(buf));
  });

  const rank = (e) => RANK[e.type];
  events.sort((a, b) => a.t - b.t || rank(a) - rank(b));
  const maxT = events.at(-1)?.t ?? 0;
  if (!events.length) throw new Error('Aucune action à enregistrer dans les traces.');
  if (events.length > MAX_EVENTS) throw new Error('Parcours trop long (5000 événements maximum).');
  if (maxT > MAX_MS) throw new Error('Parcours trop long (30 minutes maximum).');

  const journal = {
    version: 1,
    target: baseUrl,
    startedAt: new Date(startedAt).toISOString(),
    endedAt: new Date(startedAt + maxT).toISOString(),
    events,
    shots,
  };
  return { journal, files };
}
