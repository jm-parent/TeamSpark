import { sniff } from './brief.mjs';

export const TOUR_LIMITS = { durationMs: 30 * 60_000, events: 5_000, shots: 60, shotBytes: 2_000_000, totalBytes: 100_000_000, valueChars: 500 };

export class TourError extends Error {}

const EVENT_TYPES = ['navigate', 'click', 'input', 'submit', 'scroll', 'mark'];
const clip = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').trim().slice(0, max);

// Origine + chemin seulement : paramètres, fragments et identifiants d'URL portent souvent des jetons.
export function httpUrl(v, at) {
  let u;
  try {
    u = new URL(String(v));
  } catch {
    throw new TourError(`${at} : URL invalide.`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new TourError(`${at} : seules les URL http(s) sont acceptées.`);
  return u.origin + u.pathname;
}

const validTime = (t) => Number.isInteger(t) && t >= 0 && t <= TOUR_LIMITS.durationMs;

function parseEvent(e, i) {
  const at = `Événement ${i + 1}`;
  if (!e || typeof e !== 'object' || !EVENT_TYPES.includes(e.type)) throw new TourError(`${at} : type inconnu.`);
  if (!validTime(e.t)) throw new TourError(`${at} : horodatage invalide.`);
  const out = { t: e.t, type: e.type };
  if (e.shot !== undefined) out.shot = clip(e.shot, 20);
  if (e.type === 'navigate') {
    out.url = httpUrl(e.url, at);
    out.title = clip(e.title, 200);
  } else if (e.type === 'click') {
    out.target = { role: clip(e.target?.role, 40), text: clip(e.target?.text, 200) };
    if (e.url !== undefined) out.url = httpUrl(e.url, at);
  } else if (e.type === 'input') {
    out.field = { label: clip(e.field?.label, 200), kind: clip(e.field?.kind, 40) };
    if (e.masked === true || out.field.kind === 'password') out.masked = true;
    else out.value = clip(e.value, TOUR_LIMITS.valueChars);
  } else if (e.type === 'mark') {
    out.note = clip(e.note, 500);
  }
  return out;
}

// Valide un journal déjà décodé (JSON.parse) et ses captures (nom de fichier → Buffer). Lève TourError.
export function parseTour(journal, files = {}) {
  if (!journal || journal.version !== 1) throw new TourError('Version de journal non prise en charge.');
  const startedAt = Date.parse(journal.startedAt);
  const endedAt = Date.parse(journal.endedAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt < startedAt) throw new TourError('Dates de visite invalides.');
  if (endedAt - startedAt > TOUR_LIMITS.durationMs) throw new TourError('Visite trop longue (30 minutes maximum).');
  const target = httpUrl(journal.target, 'Site de départ');

  if (!Array.isArray(journal.events) || !journal.events.length) throw new TourError('Visite vide.');
  if (journal.events.length > TOUR_LIMITS.events) throw new TourError(`Visite trop volumineuse (${TOUR_LIMITS.events} événements maximum).`);
  let prev = 0;
  const events = journal.events.map((e, i) => {
    const ev = parseEvent(e, i);
    if (ev.t < prev) throw new TourError(`Événement ${i + 1} : l'horodatage décroît.`);
    prev = ev.t;
    return ev;
  });

  const shotList = Array.isArray(journal.shots) ? journal.shots : [];
  if (shotList.length > TOUR_LIMITS.shots) throw new TourError(`${TOUR_LIMITS.shots} captures maximum.`);
  const ids = new Set();
  let total = 0;
  const shots = shotList.map((s, i) => {
    const at = `Capture ${i + 1}`;
    const id = clip(s?.id, 20);
    if (!/^[\w-]+$/.test(id) || ids.has(id)) throw new TourError(`${at} : identifiant invalide ou en double.`);
    ids.add(id);
    const buf = typeof s.file === 'string' && Object.hasOwn(files, s.file) ? files[s.file] : undefined;
    const ext = Buffer.isBuffer(buf) && buf.length <= TOUR_LIMITS.shotBytes && sniff(buf, ['png', 'jpg']);
    if (!ext) throw new TourError(`${at} : PNG ou JPEG de 2 Mo maximum.`);
    if (!validTime(s.t)) throw new TourError(`${at} : horodatage invalide.`);
    total += buf.length;
    return { id, t: s.t, url: httpUrl(s.url, at), ext, buf };
  });
  if (total > TOUR_LIMITS.totalBytes) throw new TourError('Envoi trop volumineux (100 Mo maximum).');
  for (const [i, ev] of events.entries())
    if (ev.shot !== undefined && !ids.has(ev.shot)) throw new TourError(`Événement ${i + 1} : capture « ${ev.shot} » inconnue.`);
  shots.sort((a, b) => a.t - b.t);

  return { target, startedAt: new Date(startedAt).toISOString(), endedAt: new Date(endedAt).toISOString(), events, shots };
}

const MASK = '[masqué]';
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const DEMO_EMAIL = /@(?:[\w-]+\.)*example\.(?:com|org|net)$/i;
const SECRETS = [
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, // JWT
  /\b(?:ghp|gho|ghu|ghs|github_pat|sk|pk|xox[abp])[-_][A-Za-z0-9_-]{16,}/g, // jetons à préfixe connu
  /\b\d(?:[ -]?\d){11,18}\b/g, // numéros de carte, longues suites de chiffres
  /\b[A-Za-z0-9_-]{32,}\b/g, // chaînes opaques (ponytail: heuristique, un identifiant long et légitime sera masqué)
];

export function maskText(s) {
  let out = String(s).replace(EMAIL, (m) => (DEMO_EMAIL.test(m) ? m : MASK));
  for (const re of SECRETS) out = out.replace(re, MASK);
  return out;
}

// Second masquage, indépendant de celui de l'extension : le serveur ne fait pas confiance au client.
export function maskTour(tour) {
  return {
    ...tour,
    target: maskText(tour.target),
    events: tour.events.map((e) => ({
      ...e,
      ...(e.url !== undefined && { url: maskText(e.url) }),
      ...(e.value !== undefined && { value: maskText(e.value) }),
      ...(e.note !== undefined && { note: maskText(e.note) }),
      ...(e.title !== undefined && { title: maskText(e.title) }),
      ...(e.target && { target: { ...e.target, text: maskText(e.target.text) } }),
      ...(e.field && { field: { ...e.field, label: maskText(e.field.label) } }),
    })),
    shots: tour.shots.map((s) => ({
      ...s,
      url: maskText(s.url),
    })),
  };
}

const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim();

function describe(e) {
  switch (e.type) {
    case 'click':
      return `clic sur « ${oneLine(e.target.text || e.target.role || 'élément')} »`;
    case 'input':
      return e.masked ? `saisie dans « ${oneLine(e.field.label)} » (valeur masquée)` : `saisie dans « ${oneLine(e.field.label)} » : ${oneLine(e.value)}`;
    case 'submit':
      return 'envoi du formulaire';
    case 'scroll':
      return 'défilement de la page';
    case 'mark':
      return `repère : ${oneLine(e.note)}`;
  }
}

export function groupSteps(events, target) {
  const steps = [];
  events.forEach((e, i) => {
    if (e.type === 'navigate') steps.push({ title: oneLine(e.title || e.url), url: e.url, actions: [], actionEvents: [], shots: [], events: [] });
    else if (!steps.length) steps.push({ title: 'Page de départ', url: target, actions: [], actionEvents: [], shots: [], events: [] });
    const step = steps.at(-1);
    step.events.push(i);
    const action = describe(e);
    if (action) {
      step.actions.push(action);
      step.actionEvents.push(i);
    }
    if (e.shot) step.shots.push(e.shot);
  });
  return steps;
}

const list = (v) => (Array.isArray(v) ? v : []);

// Masquer une valeur = la même forme que le masquage de l'extension : masked: true, plus de value.
function maskValues(events, indices) {
  const wanted = new Set(list(indices));
  return events.map((e, i) => {
    if (!wanted.has(i) || e.type !== 'input' || e.masked) return e;
    const { value, ...rest } = e;
    return { ...rest, masked: true };
  });
}

// Les faits viennent uniquement du journal ; l'IA n'ajoute que la section « Interprétations ».
// Les corrections de revue (libellés, étapes retirées, valeurs masquées) ne modifient jamais le journal stocké.
export function tourMarkdown(tour, { title = '', context = '', interpretation = '', labels, removedSteps, maskedEvents } = {}) {
  const events = maskValues(tour.events, maskedEvents);
  const renamed = list(labels);
  const removed = new Set(list(removedSteps));
  const steps = groupSteps(events, tour.target)
    .map((s, i) => ({ ...s, title: (typeof renamed[i] === 'string' && oneLine(renamed[i]).slice(0, 200)) || s.title }))
    .filter((_, i) => !removed.has(i));
  const seconds = Math.round((Date.parse(tour.endedAt) - Date.parse(tour.startedAt)) / 1000);
  const actions = steps.flatMap((s) => s.events).filter((i) => ['click', 'input', 'submit'].includes(events[i].type)).length;
  const lines = [
    `# Visite : ${oneLine(title) || tour.target}`,
    '',
    `Contexte : ${oneLine(context) || 'non précisé'}. Site de départ : ${tour.target}`,
    '',
    '## Parcours',
    '',
    ...steps.flatMap((s, i) => [
      `${i + 1}. ${s.title} — ${s.url}`,
      ...s.actions.map((a) => `   - action : ${a}`),
      `   - résultat : ${i < steps.length - 1 ? `arrivée sur « ${steps[i + 1].title} »` : 'fin de la visite'}`,
      ...(s.shots.length ? [`   - capture : ${s.shots.join(', ')}`] : []),
    ]),
    '',
    '## Faits observés',
    '',
    `- Durée : ${seconds} s`,
    `- Étapes : ${steps.length}`,
    `- Actions : ${actions}`,
    `- Captures : ${tour.shots.length}`,
  ];
  if (interpretation) lines.push('', "## Interprétations (rédigées par l'IA, non vérifiées)", '', interpretation);
  return lines.join('\n') + '\n';
}

// tour.shots[].buf : à écrire sur disque (${id}.${ext}) puis retirer avant toute sérialisation JSON.
// Entrée unique pour la réception et la revue : valider, masquer, puis rendre.
export function buildVisit(journal, files, opts) {
  const tour = maskTour(parseTour(journal, files));
  return { tour, markdown: tourMarkdown(tour, opts) };
}
