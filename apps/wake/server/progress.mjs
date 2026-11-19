// Traduit les appels d'outils de l'agent en étapes de progression. L'avancement ne recule jamais.
export const STEPS = [
  "Analyse de l'image",
  'Découpe des éléments',
  'Chorégraphie',
  'Rendu des images',
  'Contrôle de la boucle',
  'Encodage MP4',
];

// Index d'étape -> mots-clés (nom d'outil + chemins/commandes). Le plus avancé gagne.
const RULES = [
  [1, /segment|cut-?out|matte|mask|birefnet|detour/i],
  [2, /choreo|chorégraph|scene|keyframe|storyboard/i],
  [3, /render|frame/i],
  [4, /loop|boucle/i],
  [5, /ffmpeg|encode|mp4/i],
];

export const VIDEO_STEPS = ['Analyse de la vidéo', 'Conception du film', 'Rendu des images', 'Assemblage du son'];
const VIDEO_RULES = [
  [1, /DIRECTOR|index\.html|scene|scène|hybride|reinterpret|habillage/i],
  [2, /render\.mjs|frame|rendu/i],
];
export const createVideoProgressTracker = () => createProgressTracker(VIDEO_STEPS, VIDEO_RULES);

// Lire un fichier ne lance aucune étape : seules les actions comptent.
const PASSIVE_TOOL = /^(view|read|grep|glob|list)/i;
// Contenus écrits par l'agent : leur texte ne doit pas déclencher une étape.
const CONTENT_KEYS = ['content', 'file_text', 'old_str', 'new_str', 'input', 'patch'];
const PATCH_FILE = /\*\*\* (?:Add|Update|Delete) File: (.+)/g;

// Texte soumis aux règles : nom de l'outil + chemins ou commande, sans le contenu écrit.
function signalOf(name, args) {
  if (typeof args === 'string') {
    if (!/patch/i.test(name)) return `${name} ${args}`;
    return `${name} ${[...args.matchAll(PATCH_FILE)].map((m) => m[1]).join(' ')}`;
  }
  const kept = Object.fromEntries(Object.entries(args ?? {}).filter(([key]) => !CONTENT_KEYS.includes(key)));
  return `${name} ${JSON.stringify(kept)}`;
}

// Journal borné par étape : la réponse de polling reste légère.
const LOG_LINES = 150;
const LINE_CHARS = 200;

export function createProgressTracker(steps = STEPS, rules = RULES) {
  let current = 0;
  const startedAt = steps.map(() => null);
  const endedAt = steps.map(() => null);
  const logs = steps.map(() => []);
  const skipped = steps.map(() => false);
  startedAt[0] = Date.now();

  const note = (line) => {
    logs[current] = [...logs[current], line.slice(0, LINE_CHARS)].slice(-LOG_LINES);
  };

  return {
    observe(name, args) {
      const text = signalOf(name, args);
      if (!PASSIVE_TOOL.test(name)) {
        let next = current;
        for (const [index, pattern] of rules) {
          if (index > next && pattern.test(text)) next = index;
        }
        if (next > current) {
          endedAt[current] = Date.now();
          for (let index = current + 1; index < next; index += 1) skipped[index] = true;
          current = next;
          startedAt[current] ??= Date.now();
        }
      }
      note(`${name} ${typeof args === 'string' ? args : JSON.stringify(args ?? {})}`);
    },
    log(text) {
      note(text);
    },
    finish() {
      endedAt[current] ??= Date.now();
    },
    snapshot(finished = false) {
      return steps.map((label, index) => ({
        label,
        state: finished || index < current || skipped[index] ? 'done' : index === current ? 'active' : 'pending',
        skipped: skipped[index],
        startedAt: startedAt[index],
        endedAt: endedAt[index],
        log: logs[index],
      }));
    },
  };
}

