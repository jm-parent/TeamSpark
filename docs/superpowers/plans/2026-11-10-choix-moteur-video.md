# Choix du moteur vidéo (HyperFrames, Brag, raea) et génération des 3 pour comparer

Date : 2026-11-10

## Problème

Studio ne propose qu'un moteur de rendu (Brag, qui s'appuie sur HyperFrames). L'équipe veut :

- choisir le moteur à la génération (HyperFrames, Brag ou raea) ;
- une option « Les 3 » pour comparer les trois rendus d'un même brief.

## Approche retenue

- Champ `videoEngine` dans le brief, séparé du champ `engine` (qui désigne le moteur IA Copilot ou Foundry).
- `POST /api/jobs` crée un job par moteur demandé. Avec `compare=1`, il crée les trois jobs, chacun avec son propre dossier de travail.
- Le worker lit `STUDIO_VIDEO_ENGINE` et adapte le prompt au moteur. Les trois écrivent `brag-output/brag.mp4`, donc le packaging et la validation restent inchangés.
- raea n'est proposé que si la commande `raea` existe sur le serveur.
- Le garde-fou shell n'autorise que `raea render|guide|check|help`. `raea init` et `raea add` sont refusés, car ils demandent le réseau.
- La limite par compte compte les jobs demandés : un « Générer les 3 » consomme 3 places.

## Fichiers

- `apps/studio/server/engines.mjs` (nouveau) : liste des moteurs, détection de raea, repli sur brag.
- `apps/studio/server/index.mjs` : `/api/me` expose `videoEngines` ; `POST /api/jobs` gère le mode comparaison.
- `apps/studio/server/runner.mjs` : `atAccountLimit(owner, needed)` ; env `STUDIO_VIDEO_ENGINE`.
- `apps/studio/server/worker.mjs` : prompt par moteur.
- `apps/studio/server/guard.mjs`, `steps.mjs` : règles raea et skill hyperframes.
- `apps/studio/web/src/VideoEnginePicker.tsx` (nouveau), `NewJob.tsx`, `draft.ts` : sélecteur en quatre cartes cliquables (icône + texte) : Hyperframe, Brag, Raea, Les 3. « Les 3 » est un choix du sélecteur (type `VideoChoice`) : il envoie `compare=1`, et le bouton principal devient « Générer les 3 ». Il n'y a plus de bouton séparé. Raea et « Les 3 » sont désactivés si raea n'est pas installé.
- `apps/studio/.env.example`, `docs/architecture.md` : documentation.

## Hébergement de raea (option A retenue)

- L'installateur raea exige glibc ≥ 2.38, `libfontconfig1` et `libasound2`.
- L'image de base passe de `node:24-bookworm-slim` (glibc 2.36) à `node:24-trixie-slim` (glibc 2.41). Les noms de paquets changent (`libasound2t64`, `libcups2t64`, `libatk1.0-0t64`, `libatk-bridge2.0-0t64`).
- L'image installe raea (version épinglée `RAEA_VERSION`, sans skills) et `mesa-vulkan-drivers`. Sans ce dernier, raea ne trouve aucun adaptateur GPU et échoue, même avec `--lite` (pilote lavapipe CPU).
- La base est partagée avec Studio.

## Tests et vérifications

- `npm run build` (tsc + vite) passe dans `apps/studio`.
- `npm test` passe : 195 réussis, 0 échec, 2 ignorés.
- Nouveaux tests : `engines.test.mjs`, cas raea dans `steps.test.mjs` et `guard.test.mjs`.
- Rendu raea réel bout en bout dans le worker Studio (`STUDIO_VIDEO_ENGINE=raea`, 10 s, 1920x1080, H.264) : OK.
- Non vérifié : affichage du sélecteur dans Chrome.

## SparkGen (Gen) : choix du moteur avant génération

- Moteurs proposés : HyperFrames (skill heygen-com/hyperframes), Brag (skill latent-spaces/brag) et raea (CLI installé dans l'image de base). Les quatre cartes sont actives : Hyperframe, Brag, Raea, Les 3.
- Le sélecteur (`apps/sparkgen/web/src/components/VideoEnginePicker.tsx`) apparaît avant le bouton « Génération » ; avec « Les 3 », le bouton devient « Générer les 3 ».
- « Les 3 » : un seul job, trois processus moteur. Les états (`states`) et workers sont indexés par `${jobId}:${mode}` (`agentKey` dans `apps/sparkgen/server/index.mjs`) ; le job principal garde la clé `jobId`. Chaque moteur consomme une session IA (trois sessions au total).
- Serveur : `AGENT_VIDEOS` (`apps/sparkgen/server/index.mjs`) enregistre les routes `/jobs/:id/hyperframes`, `/jobs/:id/brag` et `/jobs/:id/raea` (POST, GET, fichier MP4) avec une seule fonction `launchAgentVideo`. Le worker (`worker.mjs`) partage `runAgentVideo`. raea a son prompt dans `apps/sparkgen/server/raea.mjs` et n'a pas de skill (`skill: null`).
- Garde-fou shell (`apps/sparkgen/server/hyperframes.mjs`) : pour raea, seules les sous-commandes `render`, `guide` et `check` sont autorisées ; `init` et `add` (réseau) sont refusés.
- raea est tracé dans `RAEA_STATE` (`raea.json`) dans `video.mjs`, comme Brag.
- Le mode interactif garde son chemin actuel et ignore le sélecteur.
- Une fois la vidéo terminée, on ne peut pas changer de moteur : le serveur répond 409 « déjà générée ».
- Tests : `apps/sparkgen` `npm test` (185 réussis, 0 échec), `npm run build`, `e2e/generation.spec.ts` (5 réussis : 4 existants avec mock `raea`, et « Les 3 » qui vérifie les trois POST sur le même job et le libellé « Générer les 3 »).
- Build Docker de l'image `sparkgen` sur la base trixie et `mesa-vulkan-drivers` : OK, skill brag présent.
- Brag bout en bout dans l'image (worker réel, storyboard de 2 scènes) : OK. 214 s, MP4 H.264 1280x720, 10 s.
- raea bout en bout dans l'image (worker réel, même storyboard) : OK. 63 s, MP4 H.264 1280x720, 10 s. Premier essai en échec : aucun adaptateur GPU (lavapipe absent), corrigé par `mesa-vulkan-drivers`.
- Non vérifié : affichage du sélecteur dans Chrome ; coût et charge CPU/RAM des trois moteurs en parallèle ; canevas raea en 1280x720 (format Gen) au lieu de 1920x1080 (Studio).


## Hors périmètre de cette livraison

- Coût des 3 jobs en parallèle : à valider avec l'équipe.
