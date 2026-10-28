import type { MascotSignal } from './mascot/mood.ts';

// Un passage de la démo : ce que dit la mascotte, ce qui est mis en avant, et ce qui se passe.
export type Beat = {
  kind: 'intro' | 'type' | 'press' | 'drop' | 'open' | 'end';
  text: string;
  signal: MascotSignal;
  // Élément mis en avant, repéré par son attribut data-tour.
  target?: string;
  // Élément dont la place sert à poser la mascotte, quand il ne faut pas la poser sur la cible.
  anchor?: string;
  // Carte centrée affichée pendant le passage.
  card?: 'intro' | 'design' | 'end';
  // Délai avant le passage suivant ; sans délai, le passage attend « Continuer ».
  wait?: number;
  manual?: boolean;
};

export const BEATS: Beat[] = [
  {
    kind: 'intro',
    card: 'intro',
    signal: 'idle',
    manual: true,
    text: 'Bienvenue ! Je vous montre le parcours complet. Rien n’est consommé : la vidéo d’exemple est déjà préparée.',
  },
  {
    kind: 'type',
    target: '[data-tour="script-field"]',
    signal: 'ai',
    wait: 1200,
    text: 'Le script décrit la vidéo scène par scène. Je le remplis pour vous.',
  },
  {
    kind: 'press',
    target: '[data-tour="script-suivant"]',
    signal: 'working',
    wait: 900,
    text: 'Cliquez sur Suivant : le script devient un storyboard.',
  },
  {
    kind: 'drop',
    card: 'design',
    target: '[data-tour="design-drop"]',
    signal: 'working',
    wait: 1000,
    text: 'Ajoutez une image de référence : elle guide le design des maquettes.',
  },
  {
    kind: 'press',
    card: 'design',
    target: '[data-tour="design-ok"]',
    signal: 'done',
    wait: 900,
    text: 'Validez le design. Dans cette démo, il est illustré et n’est pas recalculé.',
  },
  {
    kind: 'open',
    target: '[data-tour="zip"]',
    anchor: '[data-tour="regen"]',
    signal: 'done',
    manual: true,
    text: 'La vidéo est prête. Téléchargez le zip : il contient la version interactive.',
  },
  {
    kind: 'end',
    card: 'end',
    signal: 'idle',
    manual: true,
    text: 'Voulez-vous le faire vous-même maintenant ?',
  },
];

const MASCOT_W = 240;
const MASCOT_H = 170;
const GAP = 16;
const EDGE = 8;

type Box = { top: number; left: number; right: number; bottom: number };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// Mascotte à côté de la cible : à droite, sinon à gauche, sinon dessous. Null sur écran étroit : elle se fixe en bas.
export function mascotSpot(target: Box | null, vw: number, vh: number): { top: number; left: number } | null {
  if (!target || vw < 720) return null;
  const top = clamp(target.top, EDGE, vh - MASCOT_H - EDGE);
  const right = target.right + GAP;
  const left = target.left - GAP - MASCOT_W;
  const fit = [right, left].find((x) => x >= EDGE && x + MASCOT_W <= vw - EDGE);
  if (fit !== undefined) return { top, left: fit };
  return {
    top: clamp(target.bottom + GAP, EDGE, vh - MASCOT_H - EDGE),
    left: clamp(target.left, EDGE, vw - MASCOT_W - EDGE),
  };
}
