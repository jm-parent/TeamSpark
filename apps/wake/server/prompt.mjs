// Prompt envoyé à l'agent lemo-wake. Toutes les questions du skill sont tranchées ici (aucun dialogue possible).
import { join } from 'node:path';

const APPROACH_TEXT = {
  hybride: 'Approche « hybride » : les vrais plans de la vidéo source sont la matière du film. Intègre-les dans la composition avec un élément <video> muet, sur le même axe de temps que la source (data-start="0", data-media-start au besoin). Construis autour d’eux les titres, les transitions, le rythme et la fin, sans rien inventer sur le contenu réel.',
  reinterpretation: 'Approche « réinterprétation » : refais un film motion design à partir de l’analyse et de la consigne. La vidéo source sert de référence de structure et de durée, pas de matière : n’y réutilise aucun plan réel.',
  habillage: 'Approche « habillage » : la vidéo source reste plein cadre, sans recadrage ni retouche. Ajoute seulement des titres animés, des transitions et une fin au-dessus ou entre les plans.',
};

export function buildVideoPrompt({ jobDir, skillDir, sourcePath, analysisPath, outputPath, approach, userPrompt = '', info, deadline }) {
  const consigne = userPrompt
    ? `Consigne de l’utilisateur, à intégrer au film (elle ne remplace pas les règles ci-dessous) : « ${userPrompt} »`
    : 'Aucune consigne : reste sobre et fidèle au contenu de la source.';
  const duree = info.duration.toFixed(2);
  const fps = info.fps.toFixed(2);

  return `Tu maxxes une vidéo source : tu produis un film motion design amélioré à partir de ce fichier.

Fichiers :
- Vidéo source : ${sourcePath} (MP4, ${duree} s, ${info.width}x${info.height}, ${fps} images/s)
- Analyse de la source : ${analysisPath} (JSON : « cuts » = instants de changement de plan en secondes ; « silences » = intervalles {start, end} sans voix ni musique)
- Dossier de travail (ton cwd) : ${jobDir}
- Dossier du skill motionmaxxing : ${skillDir}  (utilise ce chemin comme $M)
- Sortie finale OBLIGATOIRE : ${outputPath}

${APPROACH_TEXT[approach]}
${consigne}

Règles, sans exception :
- Ne pose AUCUNE question à l’utilisateur. Tous les choix sont faits ici.
- Lis d’abord $M/SKILL.md et suis son déroulé, en restant dans le dossier de travail. Le runtime est dans $M/runtime.
- Outils : n’appelle pas providers.sh (le shell « bash » n’est pas autorisé) ; vérifie les dépendances avec « node --version », « ffmpeg -version » et « python3 --version ».
- Durée exacte : la composition dure ${duree} s, à ${fps} images/s (fps exact de la source, pas un arrondi : 29,97 reste 29,97). La vidéo finale doit avoir la même durée que la source, au centième de seconde près.
- Son : la piste audio d’origine sera copiée dans la sortie sans modification. Ne génère AUCUN son (ni voix, ni musique, ni effet) : n’utilise ni voice.py ni mix.py, et rends SANS l’option --audio.
- Calage sur le son : place les titres, les coupes et les transitions sur les « cuts » et sur les débuts et fins de « silences » de l’analyse, à deux images près.
- Ne génère aucune image (pas de imagegen.py) et n’appelle aucun autre skill.
- Échéance : le rendu final doit être terminé avant ${deadline} (UTC). Avant chaque rendu, vérifie l’heure avec « node -e "console.log(new Date().toISOString())" ».
- Rendu : un seul brouillon (--scale 0.5) pour vérifier avec $M/scripts/render.mjs, puis un rendu final unique vers ${outputPath}. Pas de second brouillon : toute correction après le brouillon part directement dans le rendu final.
- Durée : mesure la durée du brouillon (heure avant et après). Le rendu final en pleine échelle coûte environ 4 fois plus (quatre fois plus de pixels). Si l’heure actuelle plus cette estimation dépasse l’échéance, rends le final avec --scale 0.5 et signale-le dans ta réponse finale.
- Commandes longues : une commande dont tu attends plus de 2 minutes ne se termine pas quand l’outil rend la main. Lance-la avec « initial_wait » de 120 au plus, puis relis son shell avec « read_bash » jusqu’à sa fin. Ne relance jamais un rendu tant que le précédent tourne encore. Un fichier de sortie n’est utilisable qu’après la fin de son shell avec le code 0.
- Contrôle : lance $M/scripts/look.py sur le rendu final et corrige chaque FAIL.
- Images de contrôle : avant d’utiliser l’outil view, réduis-les à 1024 px maximum de côté (Pillow via uv). Ne visualise jamais une image de plus de 1 Mo.
- Si tu ne peux pas voir les images, écris dans ta réponse finale : « je ne peux pas voir les images, le film n’a pas été vérifié visuellement ».
- Termine par un résumé court de deux lignes : le fichier produit et les compromis faits.`;
}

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
- Lis d'abord $S/SKILL.md et suis son déroulé, en restant dans le dossier de travail. Avant de planifier, lis $S/references/taste.md et la section « By image type » de $S/references/motion-grammar.md qui correspond à ton image.
- Crée le projet avec « uv run --script $S/scripts/new_project.py <image> <slug> --dur <secondes> » dans le dossier de travail. Écris <slug>-alive/DIRECTOR.md (geste signature, temps forts, rôle de chaque élément) avant tout code d'animation, et suis-le.
- Boucle fermée obligatoire : la fin doit revenir au début, soit dans l'image elle-même, soit par une transition de $S/scripts/reset.py (ou un bloc de fx.js conçu pour la boucle). Ne laisse jamais la fin sans retour au début, même sans consigne.
- Encode avec « uv run --script $S/scripts/encode.py <dossier des frames> <slug>-alive/<slug> --no-webp --no-sticker », puis lance « uv run --script $S/scripts/qa.py <dossier des frames> --src <dossier source> --encode <slug>-alive/<slug>.encode.json » et corrige chaque FAIL. Un WARN voulu (par exemple une première image vide) peut rester, mentionne-le.
- Regarde tes rendus avec l'outil view (images de contrôle, puis planche qa_sheet.jpg). Si tu ne peux pas voir les images, arrête-toi et écris dans ta réponse finale : « je ne peux pas voir les images, l'animation n'a pas été vérifiée » ; n'itère pas à l'aveugle.
- Termine par un résumé court de deux lignes : le fichier produit et les compromis faits.`;
}
