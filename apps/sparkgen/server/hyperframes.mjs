// Vidéo HyperFrames : une session agent suit le skill hyperframes (installé dans l'image de base) et monte la vidéo depuis les scènes.
// La session Copilot a des outils, mais chaque demande de permission est filtrée ici : tout ce qui sort du job est refusé.
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { describeDesign } from './storyboard.mjs';

export const HF_OUTPUT = 'hyperframes';
export const HF_MP4 = 'hyperframes.mp4';

// Commandes du skill (hyperframes, ffmpeg, navigation de base) et de la CLI raea. Toute autre commande est refusée.
const SHELL_COMMANDS = new Set(['cd', 'npx', 'hyperframes', 'raea', 'ffmpeg', 'ffprobe', 'node', 'mkdir', 'ls', 'cat', 'cp', 'mv', 'echo', 'head', 'tail', 'wc', 'test', 'pwd', 'sleep']);
// raea : rendu, guide et vérification seulement. `init` et `add` passent par le réseau, interdit.
const RAEA_SUBCOMMANDS = new Set(['render', 'guide', 'check']);

const within = (root, path) => {
  const rel = relative(resolve(root), resolve(path));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};

// Le SDK fournit parfois la commande complète (« cat /chemin/x.json ») comme identifiant : on ne garde que l'exécutable.
const executableName = (identifier) => basename(String(identifier ?? '').trim().split(/\s+/)[0] ?? '');

// Chaque appel `raea <sous-commande>` de la ligne doit figurer dans RAEA_SUBCOMMANDS, et il doit y en avoir au moins un.
const raeaCallsAllowed = (fullCommandText) => {
  const subcommands = [...String(fullCommandText ?? '').matchAll(/\braea\s+(\S+)/g)].map((m) => m[1]);
  return subcommands.length > 0 && subcommands.every((s) => RAEA_SUBCOMMANDS.has(s));
};

// Décision de permission pour la session HyperFrames. Lecture : job et skills. Écriture : job seulement.
// Shell : commandes de la liste, sans redirection d'écriture (les fichiers passent par l'outil d'écriture).
export function decideHyperframesPermission(request, { jobDir, skillsDirs = [] }) {
  const deny = (feedback) => ({ kind: 'reject', feedback });
  switch (request?.kind) {
    case 'shell': {
      const names = (request.commands ?? []).map((c) => executableName(c.identifier));
      if (names.length === 0 || names.some((n) => !SHELL_COMMANDS.has(n))) return deny('Commande non autorisée pour la vidéo.');
      if (names.includes('raea') && !raeaCallsAllowed(request.fullCommandText)) return deny('Sous-commande raea non autorisée : render, guide ou check seulement.');
      if (request.hasWriteFileRedirection) return deny('Redirection d’écriture non autorisée : utilise l’outil d’écriture.');
      return { kind: 'approve-once' };
    }
    case 'write':
      return within(jobDir, request.fileName) ? { kind: 'approve-once' } : deny('Écriture hors du job refusée.');
    case 'read':
      return [jobDir, ...skillsDirs].some((root) => within(root, request.path)) ? { kind: 'approve-once' } : deny('Lecture hors du job refusée.');
    default:
      return deny('Outil non autorisé pour la vidéo.');
  }
}

// Étapes affichées à l'écran, dans l'ordre du skill : composition, vérification, rendu.
export const HF_PHASE_LABELS = ['Composition', 'Vérification', 'Rendu'];

// Traduit un appel d'outil de l'agent : une étape quand il lance une commande hyperframes, sinon une ligne de journal.
export function describeHyperframesActivity(data) {
  const args = data?.arguments ?? {};
  const command = String(args.command ?? '');
  if (/\bhyperframes\s+init\b/.test(command)) return { type: 'phase', id: 1 };
  if (/\bhyperframes\s+(check|lint|validate)\b/.test(command)) return { type: 'phase', id: 2 };
  if (/\bhyperframes\s+render\b/.test(command)) return { type: 'phase', id: 3 };
  const detail = String(args.path ?? args.fileName ?? command);
  const text = `Outil ${data?.toolName ?? '?'}${detail ? ` : ${detail}` : ''}`;
  return { type: 'log', text: text.length > 160 ? `${text.slice(0, 159)}…` : text };
}

// Échec d'un outil de l'agent : une ligne de journal pour que la cause apparaisse à l'écran. Rien si l'outil a réussi.
export function describeToolFailure(data) {
  if (data?.success !== false) return null;
  const code = data.error?.code ? ` (${data.error.code})` : '';
  const message = String(data.error?.message ?? '').replace(/\s+/g, ' ').trim();
  const text = `Échec d’un outil${code}${message ? ` : ${message}` : ''}`;
  return text.length > 160 ? `${text.slice(0, 159)}…` : text;
}

// Durées, scènes et style communs aux consignes vidéo (HyperFrames, Brag).
export function sceneBrief({ scenes, theme }) {
  const total = scenes.reduce((n, s) => n + s.duree, 0);
  const list = scenes.map((s, i) => `  ${i + 1}. ${s.titre} — ${s.duree} s`).join('\n');
  const design = describeDesign(theme?.design);
  const style = theme ? `- Style : thème « ${theme.nom} », ${theme.ambiance}, couleurs ${theme.couleurs.join(', ')}${design ? `, ${design}` : ''}. Respecte ces couleurs et ce design dans toute la vidéo.` : null;
  return { total, list, style };
}

// Placement des boutons d'un segment interactif : chaque libellé doit rester dans sa zone à la dernière image.
// `choix` : [{ libelle, zone: { x, y, w, h } }] en % du cadre 1280x720. Renvoie null sans zones.
export function choiceZonesBrief(choix) {
  if (!choix?.length) return null;
  const lines = choix.map(({ libelle, zone }) => `  - « ${libelle} » : x ${zone.x} %, y ${zone.y} %, largeur ${zone.w} %, hauteur ${zone.h} %`).join('\n');
  return `- Choix interactifs : à la dernière image de la dernière scène, chaque libellé doit être affiché tel quel, dans sa zone (coordonnées en % du cadre, origine en haut à gauche) :\n${lines}\n  Garde la mise en page de la maquette : ne déplace pas les boutons.`;
}

// Consigne envoyée à la session. Les durées et l'ordre des scènes sont imposés.
export function hyperframesPrompt({ jobDir, scenes, theme, skillPath }) {
  const outputDir = join(jobDir, HF_OUTPUT);
  const { total, list, style } = sceneBrief({ scenes, theme });
  return `Tu es lancé en mode non interactif pour produire une vidéo de présentation à partir d'un storyboard existant. Personne ne répondra : ne demande aucune validation, ne lance pas de serveur de prévisualisation, n'attends aucune confirmation.

Lis ${join(skillPath, 'SKILL.md')} (skill hyperframes) et suis son workflow : composition HTML, vérification, rendu MP4. Utilise la CLI \`npx hyperframes\`.

Contraintes :
- Pas de voix, pas de musique, pas d'effets sonores : aucune piste audio.
- Format paysage 1280x720.
${style ? `${style}\n` : ''}- Durées imposées : la vidéo reprend les scènes dans l'ordre, chacune durant exactement sa durée. Durée totale : ${total} s. Ne coupe pas, ne réordonne pas, ne fusionne pas et n'ajoute pas de scène.
- Source : le storyboard est dans ${join(jobDir, 'storyboard.json')}. Chaque scène a un titre, une description, une animation et un html (maquette finie, 1280x720). Reprends le contenu des maquettes et les textes tels quels, dans la langue d'origine (français). N'invente aucune affirmation absente du storyboard.
- Scènes :
${list}
- Dossier de travail, exactement : ${outputDir}. La composition y est créée, et la vidéo finale doit être ${join(outputDir, HF_MP4)}.
- Ne fais pas d'étape de publication ni de texte de partage. Écris uniquement dans ${outputDir}.
- Lance \`npx hyperframes check\` avant le rendu, et corrige les erreurs.

Quand ${join(outputDir, HF_MP4)} existe, réponds en une ligne avec son chemin. Si tu n'arrives pas à produire la vidéo, explique pourquoi en une ligne.`;
}
