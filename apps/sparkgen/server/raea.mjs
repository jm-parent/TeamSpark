// Vidéo raea : une session agent compose un TSX à partir des scènes et le rend avec la CLI raea (installée dans l'image de base).
// Pas de skill : le guide vient de `raea guide`. Permissions identiques à HyperFrames (voir hyperframes.mjs), limitées aux sous-commandes raea utiles.
import { join } from 'node:path';
import { choiceZonesBrief, sceneBrief } from './hyperframes.mjs';

export const RAEA_OUTPUT = 'raea';
export const RAEA_MP4 = 'raea.mp4';

const FPS = 30;

// Consigne envoyée à la session. Le storyboard est la seule source : pas de dépôt, donc pas d'inspection du produit.
// `zones` (segment interactif) : emplacements des libellés de choix, voir choiceZonesBrief.
export function raeaPrompt({ jobDir, scenes, theme, zones }) {
  const outputDir = join(jobDir, RAEA_OUTPUT);
  const { total, list, style } = sceneBrief({ scenes, theme });
  const choix = choiceZonesBrief(zones);
  return `Tu es lancé en mode non interactif pour produire une vidéo de présentation à partir d'un storyboard existant. Personne ne répondra : ne demande aucune validation, n'attends aucune confirmation, ne lance pas de serveur de prévisualisation.

Compose la vidéo avec raea (moteur de rendu TSX). N'utilise ni skill, ni \`npx hyperframes\`. Lis une fois \`raea guide craft\` puis \`raea guide motion\` et suis-les. N'utilise ni \`raea init\` ni \`raea add\` (réseau interdit).

Contraintes :
- Source : le storyboard est dans ${join(jobDir, 'storyboard.json')}. Chaque scène a un titre, une description, une animation et un html (maquette finie, 1280x720) : utilise le html pour les textes et la mise en page. Reprends les textes tels quels, dans la langue d'origine (français). N'invente aucune affirmation absente du storyboard.
- Pas de voix, pas de musique, pas d'effets sonores : aucune piste audio.
- Format paysage 1280x720.
${style ? `${style}\n` : ''}${choix ? `${choix}\n` : ''}- Durées imposées : la vidéo reprend les scènes dans l'ordre, chacune durant exactement sa durée. Durée totale : ${total} s, soit ${total * FPS} images à ${FPS} fps. Ne coupe pas, ne réordonne pas, ne fusionne pas et n'ajoute pas de scène.
- Scènes :
${list}
- Écris une seule composition ${join(outputDir, 'composition', 'piece.tsx')} : id "piece", durationInFrames = ${total * FPS}, exportée avec registerRoot. Les animations ne dépendent que de useCurrentFrame() (pas d'état ni d'effet).
- Rends ensuite : \`cd ${join(outputDir, 'composition')} && raea render piece.tsx -o ../${RAEA_MP4} --quality draft\`. La vidéo finale doit être ${join(outputDir, RAEA_MP4)}.
- Ne fais pas d'étape de publication ni de texte de partage. Écris uniquement dans ${outputDir}.
- Un seul rendu raea. S'il échoue, corrige la composition puis relance UNE fois, pas davantage.

Quand ${join(outputDir, RAEA_MP4)} existe, réponds en une ligne avec son chemin. Si tu n'arrives pas à produire la vidéo, explique pourquoi en une ligne.`;
}
