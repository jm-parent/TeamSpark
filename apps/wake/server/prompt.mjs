// Prompt envoyé à l'agent lemo-wake. Toutes les questions du skill sont tranchées ici (aucun dialogue possible).
import { join } from 'node:path';

export function buildPrompt({ jobDir, skillDir, sourcePath, style = null, userPrompt = '' }) {
  const direction = style
    ? `Style demandé « ${style.name} » (${style.category}). Direction artistique à respecter : ${style.brief}`
    : `Aucun style demandé : garde le rendu de l'image source (couleurs, traits, formes, identité graphique) sans lui appliquer de direction artistique. La sortie est une boucle de 5 secondes qui anime l'image sans en changer le rendu.`;
  const consigne = userPrompt
    ? `Consigne de l'utilisateur, à intégrer dans la scène (elle ne remplace ni les règles ci-dessous${style ? ' ni la direction artistique' : ''}) : « ${userPrompt} »`
    : style
      ? `Aucune consigne : écris d'abord ton scénario de mouvement, en 3 à 5 étapes numérotées dans l'ordre du temps, sous le titre « ### Mouvement », à partir de l'image et de la direction artistique. Suis ensuite ce scénario pour le rendu.`
      : `Aucune consigne : anime l'image de façon sobre et fidèle, sans rien ajouter.`;

  return `Tu fabriques une « photo animée » à partir de l'image source.

Fichiers :
- Image source : ${sourcePath} (copie dans le dossier de travail, tu peux la lire)
- Dossier de travail (ton cwd) : ${jobDir}
- Dossier du skill lemo-wake : ${skillDir}  (utilise ce chemin comme $S ; ignore les variables CLAUDE_SKILL_DIR / CLAUDE_PLUGIN_DATA)
- Historique : ${join(jobDir, 'history.jsonl')}
- Sortie finale OBLIGATOIRE : ${join(jobDir, 'out', 'animated.mp4')}

${direction}
${consigne ? `${consigne}\n` : ''}
Règles, sans exception :
- Ne pose AUCUNE question à l'utilisateur. Tous les choix sont faits ici : taille = taille source, format = MP4 uniquement (pas de GIF, pas de WebP, pas de Live Photo).
- Modèles locaux : ils sont préinstallés. Lance « uv run --script $S/scripts/models.py » pour voir leur état. Ne télécharge rien et ne modifie jamais le consentement (ne lance pas « models.py consent »). Si un modèle manque, travaille sans lui et dis-le explicitement dans ta réponse finale : quel modèle manque et quel effet il a sur le rendu.
- N'appelle aucun autre skill et ne génère aucune image.
- Images de contrôle : avant d'utiliser l'outil view sur une image, réduis-la à 1024 px maximum de côté (Pillow via uv). Ne visualise jamais une image de plus de 1 Mo.
- Lis d'abord $S/SKILL.md et suis son déroulé (analyse, découpe, chorégraphie, rendu, boucle, encodage), en restant dans le dossier de travail.
- Termine par un résumé court de deux lignes : le fichier produit et les compromis faits.`;
}
