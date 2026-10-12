import { useEffect, useSyncExternalStore } from 'react';

export const COLORS = [
  { id: 'bleu', label: 'Bleu', body: '#2f9bff', dark: '#1f6fcf', light: '#8fd0ff' },
  { id: 'vert', label: 'Vert', body: '#34c77b', dark: '#1f9459', light: '#8ee8b7' },
  { id: 'rose', label: 'Rose', body: '#ff6fb5', dark: '#d03f86', light: '#ffb3d9' },
  { id: 'orange', label: 'Orange', body: '#ff9a3c', dark: '#cc6a14', light: '#ffcd94' },
  { id: 'violet', label: 'Violet', body: '#9b7bff', dark: '#6a4ad1', light: '#cbbcff' },
  { id: 'jaune', label: 'Jaune', body: '#ffd23f', dark: '#c9a012', light: '#ffeb99' },
] as const;
export const HATS = [
  { id: 'none', label: 'Aucun' },
  { id: 'cap', label: 'Casquette' },
  { id: 'wizard', label: 'Magicien' },
  { id: 'crown', label: 'Couronne' },
  { id: 'party', label: 'Chapeau de fête' },
] as const;
export const GLASSES = [
  { id: 'none', label: 'Aucune' },
  { id: 'round', label: 'Rondes' },
  { id: 'sun', label: 'Soleil' },
] as const;

export type Prefs = { color: string; hat: string; glasses: string; visible: boolean };
export const DEFAULT_PREFS: Prefs = { color: 'bleu', hat: 'none', glasses: 'none', visible: true };
export const PREFS_KEY = 'studio-sparky';

const oneOf = (list: readonly { id: string }[], v: unknown, fallback: string) => (list.some((x) => x.id === v) ? (v as string) : fallback);

// Toute valeur inconnue ou corrompue retombe sur le défaut.
export function sanitizePrefs(raw: unknown): Prefs {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    color: oneOf(COLORS, o.color, DEFAULT_PREFS.color),
    hat: oneOf(HATS, o.hat, DEFAULT_PREFS.hat),
    glasses: oneOf(GLASSES, o.glasses, DEFAULT_PREFS.glasses),
    visible: typeof o.visible === 'boolean' ? o.visible : DEFAULT_PREFS.visible,
  };
}

export type Mood = 'idle' | 'typing' | 'thinking' | 'talking' | 'cheer' | 'eating' | 'trip';
export const pickMood = (f: Partial<Record<'trip' | 'eating' | 'cheer' | 'talking' | 'thinking' | 'typing', boolean>>): Mood =>
  f.trip ? 'trip' : f.eating ? 'eating' : f.cheer ? 'cheer' : f.talking ? 'talking' : f.thinking ? 'thinking' : f.typing ? 'typing' : 'idle';

export type Gear = 'walk' | 'ladder' | 'wings' | 'jetpack';
// dx : distance horizontale à parcourir, dy : hauteur à gagner (px).
export const pickGear = (dx: number, dy: number): Gear => (dy <= 48 ? 'walk' : dy > 420 || dx > 700 ? 'jetpack' : dy > 200 ? 'wings' : 'ladder');

export type BubbleKind = 'error' | 'hint' | 'advice';
export type Bubble = { id: number; text: string; kind: BubbleKind };
type Snap = { prefs: Prefs; bubble?: Bubble; thinking: boolean; typing: boolean; eating: boolean; cheer: boolean };

let snap: Snap = { prefs: DEFAULT_PREFS, thinking: false, typing: false, eating: false, cheer: false };
let ready = false;
let busyCount = 0;
let bubbleId = 0;
const listeners = new Set<() => void>();
const timers: Record<string, ReturnType<typeof setTimeout>> = {};

const set = (patch: Partial<Snap>) => {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
};
// Pose un drapeau booléen puis le retire après `ms`.
const pulse = (flag: 'typing' | 'eating' | 'cheer', ms: number) => {
  clearTimeout(timers[flag]);
  set({ [flag]: true });
  timers[flag] = setTimeout(() => set({ [flag]: false }), ms);
};

function init() {
  if (ready) return;
  ready = true;
  try {
    snap = { ...snap, prefs: sanitizePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null')) };
  } catch {
    // préférences illisibles : défauts
  }
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const getSnap = () => (init(), snap);
export const useSparky = () => useSyncExternalStore(subscribe, getSnap);

export function setPrefs(patch: Partial<Prefs>) {
  const prefs = sanitizePrefs({ ...snap.prefs, ...patch });
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // stockage indisponible : la préférence vaut pour la session
  }
  set({ prefs });
}

export function sparkySay(text: string, kind: BubbleKind): number {
  if (kind !== 'error' && snap.bubble?.kind === 'error') return 0; // une erreur ne cède la place qu'à la fermeture ou à sa correction
  clearTimeout(timers.bubble);
  const id = ++bubbleId;
  set({ bubble: { id, text, kind } });
  if (kind !== 'error') timers.bubble = setTimeout(() => sparkyDismiss(id), kind === 'advice' ? 16_000 : 9_000);
  return id;
}
export function sparkyDismiss(id?: number) {
  if (snap.bubble && (id === undefined || snap.bubble.id === id)) {
    clearTimeout(timers.bubble);
    set({ bubble: undefined });
  }
}
export const sparkyFeed = () => pulse('eating', 2400);
export const sparkyCheer = () => pulse('cheer', 1500);
export const sparkyTyping = () => pulse('typing', 1500);

// Compteur de références : Sparky réfléchit tant qu'au moins un appel est en cours.
export function useSparkyBusy(on: boolean) {
  useEffect(() => {
    if (!on) return;
    set({ thinking: ++busyCount > 0 });
    return () => set({ thinking: --busyCount > 0 });
  }, [on]);
}

const STEP_TIPS: Record<string, string> = {
  choice: 'Bonjour ! Choisissez le type de vidéo, je vous accompagne.',
  repo: 'Collez l’adresse de votre dépôt, puis cliquez sur Importer.',
  deck: 'Déposez votre .pptx : l’IA l’analysera pour vous.',
  tour: 'Installez l’extension, puis démarrez la visite : je regarde.',
  review: 'Relisez la visite et floutez ce qui est sensible.',
  essential: 'Titre, description et cas d’usage sont obligatoires.',
  media: 'Ajoutez vos captures dans l’ordre du parcours.',
  style: 'Choisissez le ton et la durée. Un doute ? Cliquez sur moi.',
  recap: 'Dernière relecture avant de lancer la génération !',
  job: 'Je surveille la génération avec vous.',
};

let ctx = { step: 'choice', filled: [] as string[] };
const seen = new Set<string>();
export const getSparkyContext = () => ctx;

// Annonce l'étape courante (une phrase fixe par étape et par session) et mémorise le contexte du conseil.
export function useSparkyStep(step: string, filled: string[]) {
  const key = filled.join();
  useEffect(() => {
    ctx = { step, filled };
    if (STEP_TIPS[step] && !seen.has(step)) {
      if (seen.size) sparkyCheer();
      seen.add(step);
      sparkySay(STEP_TIPS[step], 'hint');
    }
  }, [step, key]);
}

// Identifiants des éléments montrables actuellement visibles à l'écran.
export const visibleTargets = () =>
  [...document.querySelectorAll<HTMLElement>('[data-sparky]')].filter((e) => e.getClientRects().length > 0).map((e) => e.dataset.sparky!);
export const findTarget = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-sparky="${CSS.escape(id)}"]`)].find((e) => e.getClientRects().length > 0);
