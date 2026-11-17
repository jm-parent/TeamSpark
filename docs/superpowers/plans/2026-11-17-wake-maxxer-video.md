# Wake : « Maxxer cette vidéo » (MP4 en entrée, MP4 amélioré en sortie)

## Problème et intention
Un utilisateur de Wake dépose une vidéo MP4, choisit une approche, lance « Maxxer cette vidéo », suit la génération, puis obtient un écran de résultat avec la vidéo lisible et un MP4 à télécharger.

Pipeline : `MP4 → analyse ffmpeg (plans, silences) → skill motionmaxxing → MP4 avec le son d'origine`.

## Décisions
- **Approche choisie par l'utilisateur de Wake, à chaque génération** : Hybride (défaut, recommandée), Réinterprétation, Habillage.
- **Durée maximale de la source : 240 s**, taille maximale 500 Mo, MP4 uniquement.
- **Son** : la piste audio d'origine est copiée sans ré-encodage (`-c copy`) et reste identique. Les nouvelles animations sont calées sur les plans et silences détectés.
- **Délai** : un job vidéo a 60 minutes (jobs image : 25 minutes). Un seul job actif à la fois, comme avant.
- **Construction (approche A)** : un second skill, motionmaxxing, épinglé par SHA dans l'image Docker, lancé par le worker existant avec le même contrôle de permissions.
- **Flux indépendant de l'image** : onglet « Vidéo » dans les deux interfaces. Écran unique (dépôt, approche, consigne facultative, bouton), puis suivi et résultat. Les jobs vidéo apparaissent dans l'historique avec l'étiquette « Vidéo ».
- **Pas de voix ni de musique générées** : ElevenLabs et les scripts de voix/mixage ne sont pas utilisés pour les vidéos.

## Spike (validé)
- `render.mjs` rend un élément `<video>` source avec un seek déterministe : les images réelles apparaissent sous les animations.
- `render.mjs --audio` ré-encode l'audio en AAC 192 kb/s : on ne l'utilise pas. Le son est remuxé après rendu, empreinte MD5 identique à la source.
- Vitesse en 1080p : environ 7 images/s sur une composition simple, d'où le délai de 60 minutes.

## Fichiers modifiés
- `apps/wake/server/video.mjs` (nouveau) : contrôle de la source, analyse ffmpeg (`analysis.json`), remux du son, contrôle final (durée de la piste vidéo et empreinte audio).
- `apps/wake/server/app.mjs` : route `POST /api/wake/video-jobs`, fin de job commune aux images et aux vidéos (`completeJob`).
- `apps/wake/server/worker.mjs`, `runner.mjs`, `prompt.mjs`, `skills.mjs` : mode `video` (skill motionmaxxing, prompt vidéo, sortie `picture.mp4`).
- `apps/wake/server/jobs.mjs`, `stats.mjs`, `progress.mjs` : type de job, approche, étapes vidéo, type dans les statistiques.
- `apps/wake/Dockerfile` : clone épinglé de motionmaxxing (`MOTIONMAXXING_REF`), `WAKE_MOTION_DIR`.
- `apps/wake/web/src/` : `api.ts`, `useVideoJob.ts` (logique partagée), `VideoView.tsx`, onglet « Vidéo », historique.
- `apps/wake/web/src/classic/` : `VideoView.tsx`, entrée « Vidéo » du menu du compte, historique.
- `apps/wake/PRODUCT.md` : capacités vidéo.

## Vérification
- Tests serveur : 53 réussis, dont le remux et le contrôle du son avec un vrai ffmpeg, le refus d'une vidéo trop longue ou non MP4, et le parcours API complet (job vidéo maxxé, sortie MP4 servie).
- Tests web : 5 réussis. Build et vérification TypeScript passent.
- Capture navigateur (API simulée) : onglet Vidéo et écran de résultat dans les deux interfaces, lecture de la vidéo, aucune erreur console.

## Points ouverts
- Le contenu de la vidéo finale n'est pas encore vérifié de bout en bout avec un vrai agent motionmaxxing dans l'image Docker.
- Le fichier multipart est lu entièrement en mémoire (jusqu'à 500 Mo) : à surveiller en production.
- Un rendu long bloque la génération d'images pendant son exécution.
