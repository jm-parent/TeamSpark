import { useEffect, useRef, useSyncExternalStore } from 'react';

export const COLORS = [
  { id: 'bleu', label: 'Bleu', body: '#2f9bff', dark: '#1f6fcf', light: '#8fd0ff' },
  { id: 'vert', label: 'Vert', body: '#34c77b', dark: '#1f9459', light: '#8ee8b7' },
  { id: 'rose', label: 'Rose', body: '#ff6fb5', dark: '#d03f86', light: '#ffb3d9' },
  { id: 'orange', label: 'Orange', body: '#ff9a3c', dark: '#cc6a14', light: '#ffcd94' },
  { id: 'violet', label: 'Violet', body: '#9b7bff', dark: '#6a4ad1', light: '#cbbcff' },
  { id: 'jaune', label: 'Jaune', body: '#ffd23f', dark: '#c9a012', light: '#ffeb99' },
] as const;
// `lock` : succès à débloquer pour pouvoir porter l'accessoire (voir achievementsStore).
export type Accessory = { id: string; label: string; lock?: string };
export const HATS = [
  { id: 'none', label: 'Aucun' },
  { id: 'cap', label: 'Casquette' },
  { id: 'wizard', label: 'Magicien' },
  { id: 'crown', label: 'Couronne' },
  { id: 'party', label: 'Chapeau de fête' },
  { id: 'hardhat', label: 'Casque de chantier', lock: 'hat-tech' },
  { id: 'beret', label: 'Béret', lock: 'hat-general' },
  { id: 'mortar', label: 'Mortier de diplômé', lock: 'hat-deck' },
  { id: 'explorer', label: 'Chapeau d’explorateur', lock: 'hat-tour' },
  { id: 'miner', label: 'Casque de mineur', lock: 'hat-folder' },
  { id: 'headlamp', label: 'Casque à lampe', lock: 'hat-test' },
  { id: 'dollar', label: 'Haut-de-forme dollar', lock: 'hat-dollar' },
] as const satisfies readonly Accessory[];
export const GLASSES = [
  { id: 'none', label: 'Aucune' },
  { id: 'round', label: 'Rondes' },
  { id: 'sun', label: 'Soleil' },
  { id: 'star', label: 'Étoiles', lock: 'glasses-star' },
  { id: 'sleep', label: 'Bandeau de sommeil', lock: 'glasses-sleep' },
  { id: 'pirate', label: 'Cache-œil de pirate', lock: 'glasses-pirate' },
] as const satisfies readonly Accessory[];

export type Prefs = { color: string; hat: string; glasses: string; visible: boolean; bubbleScale: number };
export const DEFAULT_PREFS: Prefs = { color: 'bleu', hat: 'none', glasses: 'none', visible: true, bubbleScale: 1 };
export const BUBBLE_SCALE = { min: 0.8, max: 1.6, step: 0.1 } as const;
export const PREFS_KEY = 'studio-sparky';

// Succès débloqués ; tant qu'ils ne sont pas connus, aucun accessoire n'est retiré.
let unlockedIds: ReadonlySet<string> | undefined;
export const isLocked = (a: Accessory) => !!a.lock && !!unlockedIds && !unlockedIds.has(a.lock);

const oneOf = (list: readonly Accessory[], v: unknown, fallback: string) => (list.some((x) => x.id === v && !isLocked(x)) ? (v as string) : fallback);

// Toute valeur inconnue ou corrompue retombe sur le défaut.
export function sanitizePrefs(raw: unknown): Prefs {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    color: oneOf(COLORS, o.color, DEFAULT_PREFS.color),
    hat: oneOf(HATS, o.hat, DEFAULT_PREFS.hat),
    glasses: oneOf(GLASSES, o.glasses, DEFAULT_PREFS.glasses),
    visible: typeof o.visible === 'boolean' ? o.visible : DEFAULT_PREFS.visible,
    bubbleScale: typeof o.bubbleScale === 'number' && Number.isFinite(o.bubbleScale)
      ? Math.round(Math.min(BUBBLE_SCALE.max, Math.max(BUBBLE_SCALE.min, o.bubbleScale)) * 10) / 10
      : DEFAULT_PREFS.bubbleScale,
  };
}

// Émotions déclenchées par un résultat ; elles passent devant l'activité, puis Sparky reprend son travail.
export type Emotion = 'joy' | 'content' | 'proud' | 'sad' | 'frustrated' | 'angry' | 'worried' | 'confused';
export type Effort = 'grinding' | 'tired';
export type Mood = 'idle' | 'sleeping' | 'startled' | 'typing' | 'thinking' | 'talking' | 'eating' | 'trip' | 'hungry' | Emotion | Effort;
type MoodFlags = Partial<Record<'trip' | 'eating' | 'hungry' | 'talking' | 'thinking' | 'startled' | 'typing' | 'sleeping', boolean>> & { emotion?: Emotion; effort?: Effort };
export const pickMood = (f: MoodFlags): Mood =>
  f.trip
    ? 'trip'
    : f.eating
      ? 'eating'
      : f.emotion
        ? f.emotion
        : f.hungry
          ? 'hungry'
          : f.thinking
            ? (f.effort ?? 'thinking') // occupé, il garde sa pose de travail même quand il parle
            : f.talking
              ? 'talking'
              : f.startled
                ? 'startled'
                : f.typing
                  ? 'typing'
                  : f.sleeping
                    ? 'sleeping'
                    : 'idle';

// Séries de résultats : 1re erreur triste, 2e frustré, 3e et suivantes énervé ; 3 succès d'affilée font un héros.
export const errorMood = (streak: number): Emotion => (streak <= 1 ? 'sad' : streak === 2 ? 'frustrated' : 'angry');
export const successMood = (wins: number): Emotion => (wins >= 3 ? 'proud' : 'joy');
const STREAK_RESET = 120_000; // une erreur isolée oubliée depuis 2 min ne compte plus dans la série
const GRIND_AFTER = 45_000;
const TIRED_AFTER = 180_000;
const EMOTION_MS: Record<Emotion, number> = { joy: 2400, content: 1500, proud: 3000, sad: 12_000, frustrated: 12_000, angry: 12_000, worried: 3500, confused: 3000 };

export const SLEEP_AFTER = 30_000;
const TURN_BACK_AFTER = 600; // évite de se retourner pour un appel quasi instantané

// Ce que Sparky fait quand il est occupé, et pourquoi (affiché quand on lui demande).
export type Activity = { quoi: string; pourquoi: string };
export const activityText = (a: Activity) => `${a.quoi} ${a.pourquoi}.`;

export type Gear = 'walk' | 'ladder' | 'wings' | 'jetpack';
// dx : distance horizontale à parcourir, dy : hauteur à gagner (px).
export const pickGear = (dx: number, dy: number): Gear => (dy <= 48 ? 'walk' : dy > 420 || dx > 700 ? 'jetpack' : dy > 200 ? 'wings' : 'ladder');

export type BubbleKind = 'error' | 'hint' | 'advice';
export type BubbleAction = { label: string; run: () => void };
export type Bubble = { id: number; text: string; kind: BubbleKind; actions?: BubbleAction[] };
type Snap = {
  prefs: Prefs;
  bubble?: Bubble;
  busy?: Activity;
  thinking: boolean;
  typing: boolean;
  eating: boolean;
  hungry: boolean;
  emotion?: Emotion;
  effort?: Effort;
  sleeping: boolean;
  startled: boolean;
};

let snap: Snap = { prefs: DEFAULT_PREFS, thinking: false, typing: false, eating: false, hungry: false, sleeping: false, startled: false };
let ready = false;
const activities = new Map<symbol, Activity>();
let bubbleId = 0;
const listeners = new Set<() => void>();
const timers: Record<string, ReturnType<typeof setTimeout>> = {};

const set = (patch: Partial<Snap>) => {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
};
// Pose un drapeau booléen puis le retire après `ms`.
const pulse = (flag: 'typing' | 'eating' | 'startled' | 'hungry', ms: number) => {
  clearTimeout(timers[flag]);
  set({ [flag]: true });
  timers[flag] = setTimeout(() => set({ [flag]: false }), ms);
};
const ERROR_EMOTIONS: Emotion[] = ['sad', 'frustrated', 'angry'];
const feel = (emotion: Emotion) => {
  clearTimeout(timers.emotion);
  set({ emotion });
  timers.emotion = setTimeout(() => set({ emotion: undefined }), EMOTION_MS[emotion]);
};

// Toute activité (de l'utilisateur ou de Studio) repousse le sommeil ; si Sparky dormait, il se réveille en sursaut.
export function sparkyActivity() {
  clearTimeout(timers.sleep);
  timers.sleep = setTimeout(() => activities.size || set({ sleeping: true }), SLEEP_AFTER); // il ne s'endort pas en plein travail
  if (snap.sleeping) {
    set({ sleeping: false });
    pulse('startled', 900);
  }
}

// Écoute l'activité de l'utilisateur ; renvoie la fonction d'arrêt.
export function watchSparkyActivity() {
  const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart'];
  events.forEach((e) => addEventListener(e, sparkyActivity, { passive: true, capture: true }));
  sparkyActivity();
  return () => {
    events.forEach((e) => removeEventListener(e, sparkyActivity, { capture: true }));
    clearTimeout(timers.sleep);
    set({ sleeping: false });
  };
}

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
export const getSparkySnap = getSnap;

// Appelé quand la liste des succès est connue ou change : retire de Sparky ce qui est encore verrouillé (sans toucher au stockage).
export function setUnlocked(ids: ReadonlySet<string>) {
  unlockedIds = ids;
  init();
  set({ prefs: sanitizePrefs(snap.prefs) });
}

export function setPrefs(patch: Partial<Prefs>) {
  const prefs = sanitizePrefs({ ...snap.prefs, ...patch });
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // stockage indisponible : la préférence vaut pour la session
  }
  set({ prefs });
}

export const BUBBLE_MS = { hint: 6_000, advice: 12_000, error: 12_000 } as const;

export function sparkySay(text: string, kind: BubbleKind, actions?: BubbleAction[]): number {
  if (kind !== 'error' && snap.bubble?.kind === 'error') return 0; // une erreur ne cède la place qu'à sa fermeture ou à son expiration
  clearTimeout(timers.bubble);
  const id = ++bubbleId;
  sparkyActivity();
  if (kind === 'error') sparkyReact('error');
  set({ bubble: { id, text, kind, actions } });
  timers.bubble = setTimeout(() => sparkyDismiss(id), BUBBLE_MS[kind]); // comme un toast : le message s'efface tout seul
  return id;
}
export function sparkyDismiss(id?: number) {
  if (snap.bubble && (id === undefined || snap.bubble.id === id)) {
    clearTimeout(timers.bubble);
    if (snap.bubble.kind === 'error' && snap.emotion && ERROR_EMOTIONS.includes(snap.emotion)) {
      clearTimeout(timers.emotion);
      set({ emotion: undefined });
    }
    set({ bubble: undefined });
  }
}
export const sparkyFeed = () => (sparkyActivity(), pulse('eating', 2400));
export const sparkyTyping = () => (sparkyActivity(), pulse('typing', 1500));

export type Reaction = 'success' | 'stepOk' | 'error' | 'warning' | 'confused' | 'hungry';
let errorStreak = 0;
let winStreak = 0;
let lastErrorAt = 0;
// Fait réagir Sparky à un résultat ; l'émotion dépend de la série en cours (erreurs ou succès d'affilée).
export function sparkyReact(kind: Reaction) {
  sparkyActivity();
  clearTimeout(timers.relief);
  if (kind === 'hungry') return pulse('hungry', 1600);
  if (kind === 'error') {
    errorStreak = Date.now() - lastErrorAt > STREAK_RESET ? 1 : errorStreak + 1;
    lastErrorAt = Date.now();
    winStreak = 0;
    return feel(errorMood(errorStreak));
  }
  if (kind === 'success') {
    const relieved = errorStreak > 0;
    errorStreak = 0;
    winStreak++;
    if (!relieved) return feel(successMood(winStreak));
    feel('content'); // soulagé, puis très heureux
    timers.relief = setTimeout(() => feel(successMood(winStreak)), EMOTION_MS.content);
    return;
  }
  if (snap.emotion && (kind === 'stepOk' || ERROR_EMOTIONS.includes(snap.emotion))) return; // une émotion en cours (l'erreur affichée, un succès) garde la main
  feel(kind === 'stepOk' ? 'content' : kind === 'warning' ? 'worried' : kind);
}

const GENERIC: Activity = { quoi: 'Je travaille sur votre demande', pourquoi: 'pour avancer le plus vite possible' };

function refreshBusy(announceCompletion = true) {
  clearTimeout(timers.think);
  const previous = snap.busy;
  const busy = [...activities.values()].at(-1);
  if (!busy) {
    clearTimeout(timers.grind);
    clearTimeout(timers.tire);
    set({ busy, thinking: false, effort: undefined });
    if (previous) {
      if (announceCompletion) {
        sparkySay('C’est terminé !', 'hint');
        if (snap.bubble?.kind !== 'error') sparkyReact('stepOk');
      } else if (snap.bubble?.kind === 'hint' && snap.bubble.text === activityText(previous)) sparkyDismiss(snap.bubble.id);
    }
    return sparkyActivity(); // fin du travail : le décompte du sommeil repart
  }
  set({ busy });
  if (!previous || activityText(previous) !== activityText(busy)) sparkySay(activityText(busy), 'hint');
  if (!snap.thinking) timers.think = setTimeout(() => set({ thinking: activities.size > 0 }), TURN_BACK_AFTER);
  if (!previous) {
    // Un travail qui dure le fatigue : concentré, puis épuisé.
    timers.grind = setTimeout(() => set({ effort: 'grinding' }), GRIND_AFTER);
    timers.tire = setTimeout(() => set({ effort: 'tired' }), TIRED_AFTER);
  }
}

export function sparkySetBusy(id: symbol, activity?: Activity, announceCompletion = true) {
  const wasBusy = activities.has(id);
  if (activity) {
    if (wasBusy) activities.delete(id);
    activities.set(id, activity);
  } else activities.delete(id);
  if (wasBusy || activity) refreshBusy(announceCompletion);
}

// Sparky travaille (de profil sur son portable) tant qu'au moins une occupation est en cours ; la plus récente est celle qu'il explique.
export function useSparkyBusy(on: boolean, activity?: Activity, announceCompletion = true) {
  const id = useRef(Symbol());
  const quoi = activity?.quoi;
  const pourquoi = activity?.pourquoi;
  useEffect(() => {
    sparkySetBusy(id.current, on ? (quoi && pourquoi ? { quoi, pourquoi } : GENERIC) : undefined, announceCompletion);
  }, [on, quoi, pourquoi, announceCompletion]);
  useEffect(() => () => sparkySetBusy(id.current, undefined, false), []);
}

// Demande à Sparky ce qu'il fait : il répond en bulle avec l'activité en cours.
export function sparkyExplain() {
  if (snap.busy) sparkySay(activityText(snap.busy), 'hint');
}

const STEP_TIPS: Record<string, string> = {
  choice: 'Bonjour ! Choisissez votre type de parcours, je vous accompagne.',
  repo: 'Collez l’adresse de votre dépôt, puis cliquez sur Importer.',
  deck: 'Déposez votre document (.pptx, .docx ou .pdf) : l’IA l’analysera pour vous.',
  folder: 'Choisissez le dossier de code : je saute les dossiers de build.',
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
      if (seen.size) sparkyReact('stepOk');
      seen.add(step);
      sparkySay(STEP_TIPS[step], 'hint');
    }
  }, [step, key]);
}

// Identifiants des éléments montrables actuellement visibles à l'écran.
export const visibleTargets = () =>
  [...document.querySelectorAll<HTMLElement>('[data-sparky]')].filter((e) => e.getClientRects().length > 0).map((e) => e.dataset.sparky!);
export const findTarget = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-sparky="${CSS.escape(id)}"]`)].find((e) => e.getClientRects().length > 0);
