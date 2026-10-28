import type { MascotSignal } from './mascot/mood.ts';
import type { EcranJob } from './paths.ts';

// Un passage de la démo : ce que dit la mascotte, ce qui est mis en avant, et ce qui se passe.
export type Beat = {
  // « goto » ouvre l'écran `page` ; « explain » ne fait que montrer une zone ; « open » ouvre la vidéo.
  kind: 'intro' | 'type' | 'press' | 'drop' | 'goto' | 'explain' | 'open' | 'end';
  page?: EcranJob;
  text: string;
  signal: MascotSignal;
  // Élément mis en avant, repéré par son attribut data-tour.
  target?: string;
  // Élément dont la place sert à poser la mascotte, quand il ne faut pas la poser sur la cible.
  anchor?: string;
  // Carte centrée affichée pendant le passage.
  card?: 'intro' | 'design' | 'end';
};

export const BEATS: Beat[] = [
  {
    kind: 'intro',
    card: 'intro',
    signal: 'idle',
    text: 'Bienvenue ! Je vous montre le parcours complet. Rien n’est consommé : la vidéo d’exemple est déjà préparée.',
  },
  {
    kind: 'type',
    target: '[data-tour="script-field"]',
    signal: 'ai',
    text: 'Le script décrit la vidéo scène par scène. Je le remplis pour vous.',
  },
  {
    kind: 'press',
    target: '[data-tour="script-suivant"]',
    signal: 'working',
    text: 'Cliquez sur Suivant : le script devient un storyboard.',
  },
  {
    kind: 'drop',
    card: 'design',
    target: '[data-tour="design-drop"]',
    signal: 'working',
    text: 'Ajoutez une image de référence : elle guide le design des maquettes.',
  },
  {
    kind: 'press',
    card: 'design',
    target: '[data-tour="design-ok"]',
    signal: 'done',
    text: 'Validez le design. Dans cette démo, il est illustré et n’est pas recalculé.',
  },
  {
    kind: 'goto',
    page: 'timeline',
    target: '[data-tour="timeline-canvas"]',
    signal: 'working',
    text: 'Voici la timeline : chaque carte est une scène de la vidéo, avec son titre et sa durée.',
  },
  {
    kind: 'explain',
    target: '[data-tour="timeline-canvas"]',
    signal: 'idle',
    text: 'Glissez une carte pour la déplacer. Double-cliquez pour l’éditer : texte, durée et maquette.',
  },
  {
    kind: 'explain',
    target: '[data-tour="timeline-panel"]',
    signal: 'idle',
    text: 'Un clic sélectionne une scène : le panneau propose alors ses actions, comme Éditer, Interactive ou Supprimer.',
  },
  {
    kind: 'explain',
    target: '[data-tour="timeline-legend"]',
    signal: 'idle',
    text: 'Les couleurs distinguent les scènes, les interactions et la fin. Une interaction a des sorties : glissez-en une vers une autre scène pour créer un choix.',
  },
  {
    kind: 'explain',
    target: '[data-tour="timeline-controls"]',
    signal: 'idle',
    text: 'En haut : le zoom, le thème graphique, l’affichage des maquettes et l’ajout d’une scène vide.',
  },
  {
    kind: 'explain',
    target: '[data-tour="timeline-video"]',
    signal: 'working',
    text: 'Quand la timeline est prête, lancez la génération de la vidéo depuis ce bouton.',
  },
  {
    kind: 'open',
    target: '[data-tour="zip"]',
    anchor: '[data-tour="regen"]',
    signal: 'done',
    text: 'La vidéo est prête. Téléchargez le zip : il contient la version interactive.',
  },
  {
    kind: 'end',
    card: 'end',
    signal: 'idle',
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
