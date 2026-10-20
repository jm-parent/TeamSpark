import { useSyncExternalStore } from 'react';
import { setPrefs, setUnlocked, sparkyReact } from './sparkyStore.ts';

export type Reward = { slot: 'hat' | 'glasses'; id: string };
export type Achievement = { id: string; icon: string; title: string; hint: string; secret?: boolean; reward?: Reward };

// Les identifiants doivent rester alignés avec server/achievements.mjs (voir achievementsStore.test.ts).
export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'hat-tech', icon: '⛑️', title: 'Bâtisseur TechFlow', hint: 'Générez une vidéo avec TechFlow.', secret: true, reward: { slot: 'hat', id: 'hardhat' } },
  { id: 'hat-general', icon: '🎨', title: 'Artiste GenFlow', hint: 'Générez une vidéo avec GenFlow.', secret: true, reward: { slot: 'hat', id: 'beret' } },
  { id: 'hat-deck', icon: '🎓', title: 'Diplômé FileFlow', hint: 'Générez une vidéo avec FileFlow.', secret: true, reward: { slot: 'hat', id: 'mortar' } },
  { id: 'hat-tour', icon: '🧭', title: 'Explorateur ShowFlow', hint: 'Générez une vidéo avec ShowFlow.', secret: true, reward: { slot: 'hat', id: 'explorer' } },
  { id: 'hat-folder', icon: '⛏️', title: 'Mineur SrcFlow', hint: 'Générez une vidéo avec SrcFlow.', secret: true, reward: { slot: 'hat', id: 'miner' } },
  { id: 'hat-test', icon: '💡', title: 'Testeur TestFlow', hint: 'Générez une vidéo avec TestFlow.', secret: true, reward: { slot: 'hat', id: 'headlamp' } },
  { id: 'hat-dollar', icon: '💲', title: 'Gros budget', hint: 'Générez une vidéo au niveau « Très coûteux ».', secret: true, reward: { slot: 'hat', id: 'dollar' } },
  { id: 'glasses-sleep', icon: '😴', title: 'Petite sieste', hint: 'Laissez Studio 5 minutes sans rien faire.', secret: true, reward: { slot: 'glasses', id: 'sleep' } },
  { id: 'glasses-star', icon: '🤩', title: 'Fan de TeamSpark', hint: 'Ouvrez TeamSpark depuis la page d’accueil.', secret: true, reward: { slot: 'glasses', id: 'star' } },
  { id: 'glasses-pirate', icon: '🏴‍☠️', title: 'Pirate des médias', hint: 'Générez une vidéo sans aucun média (ni capture, ni logo importé).', secret: true, reward: { slot: 'glasses', id: 'pirate' } },
  { id: 'first-video', icon: '🎬', title: 'Clap de début', hint: 'Générez votre première vidéo.' },
  { id: 'improve', icon: '✨', title: 'Plume affûtée', hint: 'Améliorez votre texte d’orientation avec l’IA.' },
  { id: 'example', icon: '📋', title: 'Un coup de pouce', hint: 'Chargez un exemple pré-rempli dans le formulaire.' },
  { id: 'feed', icon: '🌰', title: 'Bon appétit', hint: 'Nourrissez Sparky depuis son menu.' },
  { id: 'advice', icon: '💡', title: 'Demandez conseil', hint: 'Demandez « Que dois-je faire ? » à Sparky.' },
  { id: 'stylist', icon: '🎭', title: 'Styliste', hint: 'Personnalisez Sparky depuis le menu du compte.' },
  { id: 'resume', icon: '⏯️', title: 'Reprise en main', hint: 'Reprenez une session depuis l’historique.' },
  { id: 'download', icon: '📦', title: 'Livraison', hint: 'Téléchargez le résultat d’une génération.' },
  { id: 'theme', icon: '🌗', title: 'Question de goût', hint: 'Changez le thème de l’interface.' },
  { id: 'extension', icon: '🧩', title: 'Extension installée', hint: 'Téléchargez l’extension de ShowFlow.' },
  { id: 'gauge', icon: '🔎', title: 'Curieux', hint: 'Trouvez ce que cache la jauge de quota.', secret: true },
];

export const IDLE_MS = 5 * 60_000;
export const SEEN_KEY = 'studio-achievements-seen';
const RETRY_MS = [0, 2_500, 7_000]; // l'archivage d'une génération (qui débloque ses succès) finit juste après l'événement de fin

type Unlocked = Record<string, number>;
type Snap = { loaded: boolean; unlocked: Unlocked; toasts: Achievement[] };

// Succès débloqués et pas encore annoncés.
export const unseen = (unlocked: Unlocked, seen: ReadonlySet<string>) => Object.keys(unlocked).filter((id) => !seen.has(id));

let snap: Snap = { loaded: false, unlocked: {}, toasts: [] };
let login = '';
let seen = new Set<string>();
const listeners = new Set<() => void>();
const byId = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

const set = (patch: Partial<Snap>) => {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
};
const key = () => `${SEEN_KEY}:${login}`;
const remember = () => {
  try {
    localStorage.setItem(key(), JSON.stringify([...seen]));
  } catch {
    // stockage indisponible : l'annonce pourra se répéter
  }
};
// Applique la liste serveur : verrouille/déverrouille Sparky et annonce les nouveautés.
function apply(unlocked: Unlocked) {
  const fresh = unseen(unlocked, seen).map((id) => byId.get(id)).filter((a): a is Achievement => !!a);
  fresh.forEach((a) => seen.add(a.id));
  if (fresh.length) remember();
  set({ loaded: true, unlocked, toasts: [...snap.toasts, ...fresh] });
  setUnlocked(new Set(Object.keys(unlocked)));
  if (fresh.length) sparkyReact('success');
}

// À la connexion : charge la liste du compte.
export async function startAchievements(account: string) {
  login = account;
  seen = new Set();
  snap = { loaded: false, unlocked: {}, toasts: [] };
  try {
    seen = new Set(JSON.parse(localStorage.getItem(key()) ?? '[]'));
  } catch {
    // liste illisible : tout sera réannoncé une fois
  }
  await refreshAchievements();
}

export async function refreshAchievements() {
  try {
    const r = await fetch('/api/achievements');
    if (!r.ok) return;
    const { unlocked } = await r.json();
    // Un déblocage local dont l'écriture n'a pas encore abouti n'est pas perdu.
    apply({ ...unlocked, ...Object.fromEntries(Object.entries(snap.unlocked).filter(([id]) => !(id in unlocked) && pending.has(id))) });
  } catch {
    // hors ligne : on réessaiera au prochain passage
  }
}

// Après la fin d'une génération : ses succès sont écrits un instant plus tard.
export const refreshAfterJob = () => RETRY_MS.forEach((ms) => setTimeout(refreshAchievements, ms));

const pending = new Set<string>();
// Déclare un succès constaté par le navigateur ; sans effet s'il est déjà débloqué.
export function unlock(id: string) {
  const a = byId.get(id);
  if (!a || id in snap.unlocked || pending.has(id) || !snap.loaded) return;
  pending.add(id);
  apply({ ...snap.unlocked, [id]: Date.now() });
  fetch(`/api/achievements/${id}`, { method: 'POST', keepalive: true })
    .then((r) => r.ok || Promise.reject())
    .catch(() => {
      // non enregistré : on retire le succès pour que le prochain déclenchement réessaie
      const { [id]: _, ...rest } = snap.unlocked;
      seen.delete(id);
      set({ unlocked: rest });
      setUnlocked(new Set(Object.keys(rest)));
    })
    .finally(() => pending.delete(id));
}

export const dismissToast = (id: string) => set({ toasts: snap.toasts.filter((t) => t.id !== id) });

export function equip(r: Reward) {
  setPrefs(r.slot === 'hat' ? { hat: r.id } : { glasses: r.id });
}

// Aucune interaction pendant IDLE_MS (onglet masqué compris) : bandeau de sommeil.
export function watchIdle() {
  const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart'];
  let t: ReturnType<typeof setTimeout>;
  const reset = () => (clearTimeout(t), (t = setTimeout(() => unlock('glasses-sleep'), IDLE_MS)));
  events.forEach((e) => addEventListener(e, reset, { passive: true, capture: true }));
  reset();
  return () => {
    clearTimeout(t);
    events.forEach((e) => removeEventListener(e, reset, { capture: true }));
  };
}

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
export const useAchievements = () => useSyncExternalStore(subscribe, () => snap);
