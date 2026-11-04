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

// Journal borné par étape : la réponse de polling reste légère.
const LOG_LINES = 150;
const LINE_CHARS = 200;

export function createProgressTracker() {
  let current = 0;
  const startedAt = STEPS.map(() => null);
  const endedAt = STEPS.map(() => null);
  const logs = STEPS.map(() => []);
  startedAt[0] = Date.now();

  const note = (line) => {
    logs[current] = [...logs[current], line.slice(0, LINE_CHARS)].slice(-LOG_LINES);
  };

  return {
    observe(text) {
      let next = current;
      for (const [index, pattern] of RULES) {
        if (index > next && pattern.test(text)) next = index;
      }
      if (next > current) {
        endedAt[current] = Date.now();
        current = next;
        startedAt[current] ??= Date.now();
      }
      note(text);
    },
    log(text) {
      note(text);
    },
    finish() {
      endedAt[current] ??= Date.now();
    },
    snapshot(finished = false) {
      return STEPS.map((label, index) => ({
        label,
        state: finished || index < current ? 'done' : index === current ? 'active' : 'pending',
        startedAt: startedAt[index],
        endedAt: endedAt[index],
        log: logs[index],
      }));
    },
  };
}
