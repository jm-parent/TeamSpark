// Traduit les appels d'outils de l'agent en étapes de progression. L'avancement ne recule jamais.
export const STEPS = [
  "Analyse de l'image",
  'Découpe des éléments',
  'Chorégraphie',
  'Rendu des images',
  'Contrôle de la boucle',
  'Encodage MP4',
];

// Index d'étape -> mots-clés (nom d'outil + arguments). Le plus avancé gagne.
const RULES = [
  [1, /segment|cut-?out|matte|mask|birefnet|detour/i],
  [2, /choreo|chorégraph|scene|keyframe|storyboard/i],
  [3, /render|frame/i],
  [4, /loop|boucle/i],
  [5, /ffmpeg|encode|mp4/i],
];

export function createProgressTracker() {
  let current = 0;
  return {
    observe(text) {
      for (const [index, pattern] of RULES) {
        if (index > current && pattern.test(text)) current = index;
      }
    },
    snapshot(finished = false) {
      return STEPS.map((label, index) => ({
        label,
        state: finished || index < current ? 'done' : index === current ? 'active' : 'pending',
      }));
    },
  };
}
