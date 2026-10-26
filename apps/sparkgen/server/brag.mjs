// Vidéo Brag : le skill /brag (apps/sparkgen/skills/brag) fabrique une vidéo Hyperframes à partir des scènes.
// La session Copilot a des outils, mais chaque demande de permission est filtrée ici : tout ce qui sort du job est refusé.
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const BRAG_SKILLS_DIR = join(here, '..', 'skills');
export const BRAG_SKILL_PATH = join(BRAG_SKILLS_DIR, 'brag');
export const BRAG_OUTPUT = 'brag';
export const BRAG_MP4 = 'brag.mp4';

// Commandes que le skill utilise (hyperframes, ffmpeg, navigation de base). Toute autre commande est refusée.
const SHELL_COMMANDS = new Set(['cd', 'npx', 'hyperframes', 'ffmpeg', 'ffprobe', 'node', 'mkdir', 'ls', 'cat', 'cp', 'mv', 'echo', 'head', 'tail', 'wc', 'test', 'pwd', 'sleep']);

const within = (root, path) => {
  const rel = relative(resolve(root), resolve(path));
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};

// Le SDK fournit parfois la commande complète (« cat /chemin/x.json ») comme identifiant : on ne garde que l'exécutable.
const executableName = (identifier) => basename(String(identifier ?? '').trim().split(/\s+/)[0] ?? '');

// Décision de permission pour la session Brag. Lecture : job et skills. Écriture : job seulement.
// Shell : commandes de la liste, sans redirection d'écriture (le skill écrit avec l'outil d'écriture).
export function decideBragPermission(request, { jobDir, skillsDirs = [BRAG_SKILLS_DIR] }) {
  const deny = (feedback) => ({ kind: 'reject', feedback });
  switch (request?.kind) {
    case 'shell': {
      const names = (request.commands ?? []).map((c) => executableName(c.identifier));
      if (names.length === 0 || names.some((n) => !SHELL_COMMANDS.has(n))) return deny('Commande non autorisée pour Brag.');
      if (request.hasWriteFileRedirection) return deny('Redirection d’écriture non autorisée : utilise l’outil d’écriture.');
      return { kind: 'approved' };
    }
    case 'write':
      return within(jobDir, request.fileName) ? { kind: 'approved' } : deny('Écriture hors du job refusée.');
    case 'read':
      return [jobDir, ...skillsDirs].some((root) => within(root, request.path)) ? { kind: 'approved' } : deny('Lecture hors du job refusée.');
    default:
      return deny('Outil non autorisé pour Brag.');
  }
}

// Étapes du SKILL (references/step-N-*.md) et libellés affichés à l'écran.
export const BRAG_PHASE_LABELS = ['Inspection', 'Plan', 'Composition', 'Livraison'];

// Traduit un appel d'outil de l'agent : une étape quand il lit une référence step-N, sinon une ligne de journal.
export function describeBragActivity(data) {
  const args = data?.arguments ?? {};
  const path = String(args.path ?? '');
  const phase = /references[\\/]step-([1-4])-/.exec(path);
  if (phase) return { type: 'phase', id: Number(phase[1]) };
  const detail = String(args.path ?? args.fileName ?? args.command ?? '');
  const text = `Outil ${data?.toolName ?? '?'}${detail ? ` : ${detail}` : ''}`;
  return { type: 'log', text: text.length > 160 ? `${text.slice(0, 159)}…` : text };
}

// Consigne envoyée à la session. Les durées et l'ordre des scènes sont imposés (pas de cadrage 15–25 s).
export function bragPrompt({ jobDir, scenes }) {
  const outputDir = join(jobDir, BRAG_OUTPUT);
  const total = scenes.reduce((n, s) => n + s.duree, 0);
  const list = scenes.map((s, i) => `  ${i + 1}. ${s.titre} — ${s.duree} s`).join('\n');
  return `Tu es lancé en mode non interactif pour produire une vidéo de présentation à partir d'un storyboard existant. Personne ne répondra : ne demande aucune validation, ne lance pas de serveur de prévisualisation, n'attends aucune confirmation.

Lis ${join(BRAG_SKILL_PATH, 'SKILL.md')} et suis son workflow (étapes 1 à 4), avec ces dérogations :
- N'utilise pas brag-slim, même si tu es Opus 5.5 : suis le workflow complet de ce SKILL.md.
- Options : pas de voix (--voice désactivé), pas de musique, pas d'effets sonores, ton "default", format paysage 1280x720.
- Durées imposées : la vidéo reprend les scènes dans l'ordre, chacune durant exactement sa durée. Durée totale : ${total} s. Cette règle remplace la contrainte de 15 à 25 secondes du SKILL.md. Ne coupe pas, ne réordonne pas, ne fusionne pas et n'ajoute pas de scène.
- Source : le storyboard est dans ${join(jobDir, 'storyboard.json')}. Chaque scène a un titre, une description, une animation et un html (maquette finie, 1280x720). Reprends le contenu des maquettes et les textes tels quels, dans la langue d'origine (français). N'invente aucune affirmation absente du storyboard.
- Scènes :
${list}
- Dossier de sortie, exactement : ${outputDir} (sans horodatage). Plan dans ${join(outputDir, 'brag-plan.md')}, composition dans ${join(outputDir, 'composition')}, vidéo finale ${join(outputDir, 'brag.mp4')}.
- Ne fais pas l'étape de poster ni le texte de partage. Écris uniquement dans ${outputDir}.
- Valide avec \`npx hyperframes check\` avant le rendu, et corrige les erreurs.

Quand ${join(outputDir, 'brag.mp4')} existe, réponds en une ligne avec son chemin. Si tu n'arrives pas à produire la vidéo, explique pourquoi en une ligne.`;
}
