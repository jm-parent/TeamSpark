// Vidéo Brag : une session agent suit le skill brag (installé dans l'image) et monte la vidéo depuis les scènes.
// Permissions et journal identiques à HyperFrames (voir hyperframes.mjs) : le skill s'appuie sur la CLI hyperframes.
import { join } from 'node:path';
import { choiceZonesBrief, sceneBrief } from './hyperframes.mjs';

export const BRAG_OUTPUT = 'brag';
export const BRAG_MP4 = 'brag.mp4';

// Consigne envoyée à la session. Le storyboard est la seule source : pas de dépôt, donc pas d'inspection du produit.
// `zones` (segment interactif) : emplacements des libellés de choix, voir choiceZonesBrief.
export function bragPrompt({ jobDir, scenes, theme, skillPath, zones }) {
  const outputDir = join(jobDir, BRAG_OUTPUT);
  const { total, list, style } = sceneBrief({ scenes, theme });
  const choix = choiceZonesBrief(zones);
  return `Tu es lancé en mode non interactif pour produire une vidéo de présentation à partir d'un storyboard existant. Personne ne répondra : ne demande aucune validation, n'attends aucune confirmation, ne lance pas de serveur de prévisualisation.

Lis ${join(skillPath, 'SKILL.md')} (skill brag) et suis son workflow jusqu'au fichier MP4. L'aperçu et l'approbation avant rendu sont déjà donnés : saute-les. L'étape d'inspection du produit est remplacée par le storyboard. Le skill s'appuie sur la CLI \`npx hyperframes\`.

Contraintes :
- Source : le storyboard est dans ${join(jobDir, 'storyboard.json')}. C'est le seul contenu : ne cherche ni README, ni dépôt, ni capture ailleurs. Chaque scène a un titre, une description, une animation et un html (maquette finie, 1280x720). Reprends les textes tels quels, dans la langue d'origine (français). N'invente aucune affirmation absente du storyboard.
- Pas de voix, pas de musique, pas d'effets sonores : aucune piste audio.
- Format paysage 1280x720.
${style ? `${style}\n` : ''}${choix ? `${choix}\n` : ''}- Durées imposées : la vidéo reprend les scènes dans l'ordre, chacune durant exactement sa durée. Durée totale : ${total} s. Ne coupe pas, ne réordonne pas, ne fusionne pas et n'ajoute pas de scène.
- Scènes :
${list}
- Dossier de travail, exactement : ${outputDir}. La vidéo finale doit être ${join(outputDir, BRAG_MP4)}.
- Ne fais pas d'étape de publication ni de texte de partage. Écris uniquement dans ${outputDir}.
- Lance \`npx hyperframes check\` avant le rendu, et corrige les erreurs. Un seul rendu : s'il échoue, corrige puis relance UNE fois, pas davantage.

Quand ${join(outputDir, BRAG_MP4)} existe, réponds en une ligne avec son chemin. Si tu n'arrives pas à produire la vidéo, explique pourquoi en une ligne.`;
}
