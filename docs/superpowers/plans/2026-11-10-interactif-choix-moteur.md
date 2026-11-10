# Vidéo interactive : choix du moteur (HyperFrames, Brag, raea, « Les 3 »)

## Problème

Sur Gen, un storyboard qui contient une scène interactive ignore le sélecteur de moteur : `launch` lance `startInteractive` seul, et chaque segment est rendu par HyperFrames (`renderSegmentHyperframes`). Demande : choisir le moteur aussi pour l'interactif, et « Les 3 » doit produire trois lecteurs.

## Décisions prises avec JM

- **Boutons (A)** : le moteur place chaque libellé de choix aux coordonnées mesurées sur la maquette HyperFrames (zones en %). Ce placement n'est pas garanti pour Brag et raea : il doit être vérifié sur un vrai job (image extraite à la fin du segment, contrôle visuel).
- **Durée acceptée** : environ 3 à 4 min par segment pour Brag ou raea.
- **« Les 3 » interactif** : trois ZIP séparés, un par moteur, chacun lisible seul.

## Approche

1. **Rendu d'un segment par moteur** (`apps/sparkgen/server/interactive.mjs`, `renderInteractive`) : `render` devient une fonction choisie selon le moteur. HyperFrames garde `renderSegmentHyperframes`. Brag et raea reçoivent les scènes du segment, les libellés et les zones, et doivent placer chaque libellé dans la zone indiquée. Ils renvoient les zones mesurées (le lecteur en a besoin).
2. **Prompts** (`brag.mjs`, `raea.mjs`) : mode « segment interactif » qui ajoute les libellés et les zones au prompt.
3. **Sorties par moteur** : `interactive/<moteur>/` contient `segment-N.mp4`, `story.json`, `index.html` et `interactive-<moteur>.zip`. Les noms fixes (`INTERACTIVE_ZIP`, etc.) deviennent paramétrés par moteur.
4. **État par moteur** : un fichier d'état par moteur, et une clé `${jobId}:interactive:${moteur}` dans `states` et `workers`, sur le modèle de `agentKey`. `isFrozen` couvre les fichiers des trois moteurs.
5. **Routes** : `POST /jobs/:id/interactive` accepte `engine` (défaut `hyperframes`, pour la compatibilité). `GET` et le ZIP prennent aussi `engine`. « Les 3 » lance les trois moteurs en parallèle, comme pour la vidéo linéaire.
6. **Client** (`VideoScreen.tsx`, `VideoEnginePicker.tsx`) : le sélecteur apparaît aussi pour un storyboard interactif. Le bouton appelle `startInteractive(jobId, engine)`. Les cartes « Terminé » et les téléchargements sont par moteur ; « Les 3 » affiche trois ZIP.
7. **Tests** : unitaires (chemins et noms par moteur, clés d'état, prompt de segment), e2e (sélecteur visible en interactif, appel avec le bon `engine`).
8. **Validation réelle** : un storyboard interactif court (au moins deux segments) rendu avec Brag puis raea dans le conteneur. Contrôle : image à la fin de chaque segment, bouton au bon endroit, clic sur la zone qui mène à la bonne cible.

## Points de vigilance

- Temps : chaque segment prend environ 3 à 4 min par moteur. Un storyboard de 5 segments : 15 à 20 min par moteur, 45 à 60 min pour « Les 3 ».
- Coût IA : un appel agent par segment et par moteur. « Les 3 » multiplie le coût par trois.
- Concurrence : trois moteurs en parallèle sur une machine peuvent saturer CPU et RAM (non testé).
- Alignement des zones : non garanti pour Brag et raea. Si le contrôle réel échoue, il faudra revenir sur l'option B.
- Le mode linéaire ne change pas.

## Design retenu

- HyperFrames interactif garde son emplacement actuel à la racine du job (`interactive.json`, `story.json`, `index.html`, `interactive.zip`, `segment-N.mp4`).
- Brag et raea : dossier `interactive-<moteur>/` (segments, manifeste, lecteur, ZIP) et état `interactive-<moteur>.json` à la racine du job.
- Zones en pourcentage de la trame 1280x720, mesurées par `measureZones` et `measureChoices` (`video.mjs`). Une zone déjà mesurée est conservée.
- Brag et raea posent les libellés par le prompt de l'agent, pas par un calque HTML. L'alignement reste à vérifier sur un vrai rendu.
- `interactive-agent.mjs` mesure uniquement les zones manquantes ; si une zone reste absente, il renvoie les zones sans appeler l'agent.
- `POST /jobs/:id/interactive?engine=` : 400 si moteur inconnu, 409 si le job n'est pas terminé, si une maquette HTML manque, si le moteur est déjà fait ou si sa clé est occupée.
- Coût : l'usage IA est rangé sous l'étape `interactive-<moteur>`, donc hors coût du storyboard.
- Pas de changement de moteur après la fin du rendu.

## Résultats des tests

- `npm test` (`apps/sparkgen`) : 195 réussis, 0 échec.
- `npm run build` : OK.
- Playwright `e2e/generation.spec.ts` : 7 réussis, 0 échec (dont deux tests de choix de moteur en interactif : `brag` et « Les 3 »).
- Le mock de l'endpoint interactif renvoie désormais `usage`. Sans cela, la page plante (`reading 'aiu'`), car le client appelle `getInteractive` pour les trois moteurs à chaque chargement.

## Reste à faire

- Validation réelle (Brag et raea) : non faite. Coût : environ 3 à 4 min par segment et par moteur.
- Coût de « Les 3 » : environ trois fois celui d'un moteur seul.

## Todos

- `interactive-engine-render` : rendu d'un segment par moteur, zones renvoyées.
- `interactive-engine-prompts` : prompts de segment pour Brag et raea.
- `interactive-engine-paths` : sorties, états et clés par moteur ; `isFrozen`.
- `interactive-engine-routes` : routes `engine`, « Les 3 » en trois ZIP.
- `interactive-engine-client` : sélecteur en interactif, téléchargements par moteur.
- `interactive-engine-tests` : tests unitaires et e2e.
- `interactive-engine-validate` : validation réelle des zones avec Brag et raea.
