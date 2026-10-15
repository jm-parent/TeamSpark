import { useSyncExternalStore } from 'react';

// Œuf de Pâques : 5 clics sur la jauge de quota font tomber des graines ; Sparky les mange au rythme où le quota se consomme.

export const SEEDS_KEY = 'studio-sparky-seeds';
export const SEED_W = 10;
const MAX_SEEDS = 100;
const GRAVITY = 1800; // px/s²
const BOUNCE = 0.4;
const REST_VY = 90; // sous cette vitesse verticale au sol, la graine ne rebondit plus
const FLOOR_FRICTION = 0.002; // part de vitesse horizontale conservée après 1 s de glisse
const POKE_RADIUS = 40;
export const POLL_MS = 60_000;

// y : hauteur au-dessus du sol (0 = posée).
export type Body = { id: number; x: number; y: number; vx: number; vy: number; rot: number; rest: boolean };
type Stored = { total: number; remAtDrop: number; seeds: { id: number; fx: number }[] };

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

export const seedTotal = (pctUsed: number) => Math.round(100 - clamp(pctUsed, 0, 100));

// Nombre de graines qui doivent rester : proportionnel au quota restant ; jamais de regain ; 100 % consommé → aucune.
export const seedTarget = (total: number, remAtDrop: number, pctUsed: number) =>
  remAtDrop <= 0 ? 0 : clamp(Math.round((total * (100 - clamp(pctUsed, 0, 100))) / remAtDrop), 0, total);

// Un pas de simulation ; `max` = abscisse maximale d'une graine.
export function stepSeed(b: Body, dtRaw: number, max: number) {
  if (b.rest) return;
  const dt = Math.min(dtRaw, 1 / 30);
  b.vy -= GRAVITY * dt;
  b.y += b.vy * dt;
  b.x += b.vx * dt;
  b.rot += b.vx * dt * 2;
  if (b.y <= 0) {
    b.y = 0;
    if (-b.vy < REST_VY) b.vy = 0;
    else (b.vy = -b.vy * BOUNCE), (b.vx *= 0.7);
  }
  if (b.y === 0 && b.vy === 0) {
    b.vx *= Math.pow(FLOOR_FRICTION, dt);
    if (Math.abs(b.vx) < 4) b.vx = 0;
  }
  if (b.x < 0 || b.x > max) {
    b.x = clamp(b.x, 0, max);
    b.vx = -b.vx * 0.5;
  }
  b.rest = b.y === 0 && b.vy === 0 && b.vx === 0;
}

// Aspirateur : la graine est tirée vers `dir` (-1 gauche, 1 droite), sans mur ; elle saute un peu en glissant. Renvoie vrai une fois sortie de l'écran.
const SUCTION = 2600; // px/s²
export function suckSeed(b: Body, dtRaw: number, dir: -1 | 1, width: number) {
  const dt = Math.min(dtRaw, 1 / 30);
  b.rest = false;
  b.vx += dir * SUCTION * dt;
  b.vy -= GRAVITY * dt;
  b.y += b.vy * dt;
  b.x += b.vx * dt;
  b.rot += b.vx * dt * 3;
  if (b.y <= 0) (b.y = 0), (b.vy = 90 + ((b.id * 31) % 5) * 40);
  return b.x < -SEED_W * 2 || b.x > width + SEED_W;
}

// Un clic fait sauter la graine touchée (à l'opposé du pointeur) et bouscule ses voisines.
export function poke(bodies: Body[], hitId: number, px: number, rand = Math.random) {
  const hit = bodies.find((b) => b.id === hitId);
  if (!hit) return;
  for (const b of bodies) {
    const near = Math.abs(b.x - hit.x);
    if (b !== hit && near > POKE_RADIUS) continue;
    const power = b === hit ? 1 : 0.4 * (1 - near / POKE_RADIUS);
    const dir = Math.sign(b.x - px) || (rand() < 0.5 ? -1 : 1);
    b.vy = (380 + rand() * 180) * power;
    b.vx += dir * (60 + rand() * 140) * power;
    b.rest = false;
  }
}

// Toute donnée illisible ou incohérente donne un sol vide.
export function sanitizeSeeds(raw: unknown): Stored {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const seeds = (Array.isArray(o.seeds) ? o.seeds : [])
    .filter((s): s is { id: number; fx: number } => !!s && Number.isInteger(s.id) && Number.isFinite(s.fx))
    .slice(0, MAX_SEEDS)
    .map((s) => ({ id: s.id, fx: clamp(s.fx, 0, 1) }));
  const total = Number.isFinite(o.total) ? clamp(o.total as number, 0, MAX_SEEDS) : 0;
  const remAtDrop = Number.isFinite(o.remAtDrop) ? clamp(o.remAtDrop as number, 0, 100) : 0;
  return seeds.length && total && remAtDrop ? { total, remAtDrop, seeds } : { total: 0, remAtDrop: 0, seeds: [] };
}

type Snap = { ids: number[]; owed: number; eating: number[]; vacuum: -1 | 0 | 1 };
let snap: Snap = { ids: [], owed: 0, eating: [], vacuum: 0 };
let total = 0;
let remAtDrop = 0;
let nextId = 1;
let ready = false;
const bodies = new Map<number, Body>();
const listeners = new Set<() => void>();
const wakers = new Set<() => void>();

const set = (patch: Partial<Snap>) => {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
};
const wake = () => wakers.forEach((w) => w());
const maxX = () => Math.max(0, innerWidth - SEED_W);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function saveSeeds() {
  try {
    const w = maxX() || 1;
    const seeds = snap.ids.map((id) => ({ id, fx: (bodies.get(id)?.x ?? 0) / w }));
    if (seeds.length) localStorage.setItem(SEEDS_KEY, JSON.stringify({ total, remAtDrop, seeds }));
    else localStorage.removeItem(SEEDS_KEY);
  } catch {
    // stockage indisponible : les graines valent pour la session
  }
}

function init() {
  if (ready) return;
  ready = true;
  try {
    const s = sanitizeSeeds(JSON.parse(localStorage.getItem(SEEDS_KEY) ?? 'null'));
    total = s.total;
    remAtDrop = s.remAtDrop;
    for (const { id, fx } of s.seeds) bodies.set(id, { id, x: fx * maxX(), y: 0, vx: 0, vy: 0, rot: (id * 53) % 180, rest: true });
    nextId = Math.max(0, ...s.seeds.map((x) => x.id)) + 1;
    snap = { ...snap, ids: s.seeds.map((x) => x.id) };
  } catch {
    // données illisibles : sol vide
  }
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const getSnap = () => (init(), snap);
export const useSeeds = () => useSyncExternalStore(subscribe, getSnap);
export const getSeedBody = (id: number) => (init(), bodies.get(id));
export const getSeedBodies = () => (init(), [...bodies.values()]);
export const onSeedsWake = (w: () => void) => (wakers.add(w), () => void wakers.delete(w));

// Le 5ᵉ clic : les graines tombent depuis `origin` (coordonnées écran). Un nouveau déclenchement remplace les précédentes.
export function dropSeeds(pctUsed: number, origin: { x: number; y: number }, floor = 6) {
  init();
  const n = seedTotal(pctUsed);
  if (n <= 0) return;
  bodies.clear();
  const still = reduced();
  const ids = Array.from({ length: n }, () => nextId++);
  for (const id of ids) {
    const x = still ? Math.random() * maxX() : clamp(origin.x + (Math.random() - 0.5) * 60, 0, maxX());
    bodies.set(id, {
      id,
      x,
      y: still ? 0 : Math.max(0, innerHeight - floor - origin.y) + Math.random() * 80,
      vx: still ? 0 : (Math.random() - 0.5) * 360,
      vy: still ? 0 : Math.random() * 120,
      rot: Math.random() * 180,
      rest: still,
    });
  }
  total = n;
  remAtDrop = n;
  set({ ids, owed: 0, eating: [], vacuum: 0 });
  saveSeeds();
  wake();
}

// Sens de l'aspiration : le bord le plus proche de l'ensemble des graines.
export const getVacuum = () => (init(), snap.vacuum);
export function vacuumSeeds() {
  init();
  if (!snap.ids.length || snap.vacuum) return;
  const xs = getSeedBodies().map((b) => b.x);
  const dir = xs.reduce((a, b) => a + b, 0) / xs.length < maxX() / 2 ? -1 : 1;
  if (reduced()) return removeSeeds(snap.ids);
  set({ vacuum: dir });
  wake();
}

export function pokeSeed(id: number, pointerX: number) {
  poke(getSeedBodies(), id, pointerX);
  wake();
}

// Aligne les graines sur le quota consommé : le surplus est « dû » à Sparky.
export function syncSeedQuota(pctUsed: number) {
  init();
  if (!snap.ids.length) return;
  const owed = Math.max(0, snap.ids.length - seedTarget(total, remAtDrop, pctUsed));
  if (owed !== snap.owed) set({ owed });
}

export async function fetchSeedQuota() {
  if (!getSnap().ids.length) return;
  try {
    const r = await fetch('/api/quota');
    if (!r.ok) return;
    const q = await r.json();
    if (q.source === 'copilot' && !q.unknown && !q.unlimited && Number.isFinite(q.percentUsed)) syncSeedQuota(q.percentUsed);
  } catch {
    // quota indisponible : on réessaiera au prochain passage
  }
}

// Relit le quota chaque minute tant qu'il reste des graines ; renvoie la fonction d'arrêt.
export function watchSeedQuota() {
  const t = setInterval(fetchSeedQuota, POLL_MS);
  return () => clearInterval(t);
}

// Les `n` graines libres les plus proches de `x`.
export function nearestSeeds(n: number, x: number) {
  const busy = new Set(snap.eating);
  return getSeedBodies()
    .filter((b) => !busy.has(b.id))
    .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
    .slice(0, n)
    .map((b) => b.id);
}

export const markEating = (ids: number[]) => set({ eating: [...snap.eating, ...ids] });

export function removeSeeds(ids: number[]) {
  const gone = new Set(ids);
  ids.forEach((id) => bodies.delete(id));
  const left = snap.ids.filter((id) => !gone.has(id));
  set({ ids: left, eating: snap.eating.filter((id) => !gone.has(id)), owed: Math.max(0, snap.owed - ids.length), vacuum: left.length ? snap.vacuum : 0 });
  saveSeeds();
}
