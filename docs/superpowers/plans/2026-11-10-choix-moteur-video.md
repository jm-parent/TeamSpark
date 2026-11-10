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

## Hébergement de raea (décision en attente)

- L'installateur raea exige glibc ≥ 2.38, `libfontconfig1` et `libasound2`.
- L'image de base `node:24-bookworm-slim` a glibc 2.36 : raea n'y tourne pas.
- Test effectué sur `debian:trixie-slim` avec `mesa-vulkan-drivers` (rendu CPU via lavapipe) : un MP4 de 90 images a été produit.
- Hypothèse actuelle : l'image de base n'est pas modifiée ; raea n'apparaît que si la commande est présente.
- Options à trancher : A) base trixie pour toute l'image ; B) sidecar raea en trixie ; C) raea uniquement en local.

## Tests et vérifications

- `npm run build` (tsc + vite) passe dans `apps/studio`.
- `npm test` passe : 195 réussis, 0 échec, 2 ignorés.
- Nouveaux tests : `engines.test.mjs`, cas raea dans `steps.test.mjs` et `guard.test.mjs`.
- Rendu raea réel bout en bout dans le worker Studio (`STUDIO_VIDEO_ENGINE=raea`, 10 s, 1920x1080, H.264) : OK.
- Non vérifié : affichage du sélecteur dans Chrome.

## SparkGen (Gen) : choix du moteur avant génération

- Moteurs proposés : HyperFrames (skill heygen-com/hyperframes) et Brag (skill latent-spaces/brag), installés dans l'image `sparkgen` pour l'utilisateur `sparks`.
- raea et « Les 3 » sont affichés mais désactivés sur Gen (« Non disponible sur Gen pour l'instant ») : raea ne tourne pas sur l'image de base actuelle (voir hébergement ci-dessus).
- Le sélecteur (`apps/sparkgen/web/src/components/VideoEnginePicker.tsx`) apparaît avant le bouton « Génération », tant qu'aucune vidéo interactive n'est en cours.
- Serveur : `AGENT_VIDEOS` (`apps/sparkgen/server/index.mjs`) enregistre les routes `/jobs/:id/hyperframes` et `/jobs/:id/brag` (POST, GET, fichier MP4) avec une seule fonction `launchAgentVideo`. Le worker (`worker.mjs`) partage `runAgentVideo`. Les coûts de génération excluent les deux étapes vidéo.
- Brag est tracé séparément (`BRAG_STATE` dans `video.mjs`, `brag.mjs` pour le prompt).
- Le mode interactif garde son chemin actuel et ignore le sélecteur.
- Une fois la vidéo terminée, on ne peut pas changer de moteur : le serveur répond 409 « déjà générée ».
- Tests : `apps/sparkgen` `npm test` (184 réussis), `npm run build`, `e2e/generation.spec.ts` (4 réussis, avec un mock `brag` et un mock `estimates/sequence`).
- Build Docker de l'image `sparkgen` (skill brag installé, `test -f` OK) : OK.
- Brag bout en bout dans l'image (worker réel, storyboard de 3 scènes) : OK. 177 s, MP4 H.264 1280x720, 10 s, aucune permission refusée. Échecs d'outil sans conséquence sur `npx hyperframes catalog`.
- Non vérifié : affichage du sélecteur dans Chrome.

## Hors périmètre de cette livraison

- Coût des 3 jobs en parallèle : à valider avec l'équipe.
