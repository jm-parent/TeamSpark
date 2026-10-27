# TeamSpark

**Les initiatives de l’équipe, en lumière.** TeamSpark réunit un portail d’équipe et un Studio qui transforme une idée, un dépôt, une présentation, une visite ou du code en fiche projet et vidéo de présentation.

## Le portail d’équipe

Le portail plein écran fait défiler les initiatives sur un canevas 16:9 : description, équipe, captures ou vidéo, statut et QR code pour découvrir le projet ou le contacter.

![Le portail TeamSpark présente un projet sur grand écran](docs/screenshots/teamspark-portal-new.png)

## Studio : cinq parcours pour raconter un projet

Choisissez le parcours qui correspond aux informations dont vous disposez. Chaque parcours prépare la même fiche à relire et compléter avant de régler la vidéo.

![Studio propose cinq parcours : dépôt, saisie guidée, document (PowerPoint, Word, PDF), visite guidée et dossier local](docs/screenshots/studio-parcours.png)

### TechFlow — partir d’un dépôt

Importez un dépôt GitHub ou Azure DevOps. Studio récupère le README et les métadonnées ; une analyse du code par l’IA est proposée en option. Les champs préremplis restent modifiables.

### GenFlow — décrire l’initiative

Sans dépôt, répondez aux étapes guidées. Des exemples préremplis aident à démarrer ; vous pouvez ajouter vos propres captures et choisir ou importer un logo.

### FileFlow — partir d’un document

Importez un fichier `.pptx`, `.docx`, `.ppt`, `.doc` ou `.pdf` (30 Mo maximum ; jusqu’à 40 pages ou diapositives rendues). Studio analyse le texte, les notes et les aperçus, puis préremplit la fiche et propose des aperçus pour la vidéo. La sélection et les légendes peuvent être ajustées avant la génération. **Le contenu du document est transmis aux modèles GitHub Copilot pour l’analyse.** La conversion nécessite LibreOffice et Poppler ; ils sont inclus dans l’image Docker.

### ShowFlow — montrer le produit en action

L’extension Chrome/Edge enregistre une visite guidée et ses captures. Studio en analyse les étapes, puis vous laisse relire les résultats avant de préparer la vidéo. Si l’extension manque, Studio propose de la télécharger directement depuis le parcours.

**Confidentialité :** les valeurs des champs de mot de passe et des champs sensibles ne sont pas enregistrées, mais les captures ne sont pas masquées : elles peuvent montrer tout ce qui est visible à l’écran. Les autres valeurs saisies et le texte des éléments cliqués sont transmis tels quels ; le serveur effectue un second masquage par motifs, qui ne remplace pas une relecture. Le contenu est transmis aux modèles pendant l’analyse. Vérifiez les captures, floutez les informations à protéger et choisissez le bon onglet dans le sélecteur de partage.

La visite porte sur un seul onglet ; les iframes, les nouveaux onglets et les redirections vers une autre origine ne sont pas suivis. Elle est limitée à 30 minutes, 60 captures et 5 000 événements. Ne réduisez pas les fenêtres du site et de contrôle pendant l’enregistrement.

### SrcFlow — analyser un dossier local

Sélectionnez un dossier de code, souvent `src`, même si le projet n’a pas de dépôt distant. Le navigateur ignore les dossiers de build et de dépendances (`bin`, `obj`, `Debug`, `Release`, `dist`, `node_modules`, `.git`…), les secrets (`.env`, clés, `appsettings.*.json`) et les fichiers binaires. Le serveur re-filtre aussi le contenu reçu.

Le parcours retient au plus 3 000 fichiers, 150 Ko par fichier et 16 Mo au total ; les README, manifestes et fichiers proches de la racine passent en premier. Aucun chemin local n’est lu côté serveur. **Le code retenu est transmis aux modèles GitHub Copilot pour l’analyse.** Chrome ou Edge sont recommandés pour les gros dossiers.

## De la fiche à la vidéo Brag

Quel que soit le parcours, Studio rassemble les informations et médias dans un formulaire commun : contenu, captures, logo, ton et durée. Le récapitulatif permet de tout relire avant de lancer la génération avec votre accès GitHub Copilot. Le résultat est téléchargeable en `.zip`, prêt à être ajouté au portail.

Dans « Style & durée », le curseur **Présence des images** indique à Brag d’en utiliser moins ou davantage dans les scènes. La valeur par défaut est 50 ; c’est une préférence de composition, pas un quota. Choisissez aussi le ton, la durée, le modèle disponible et le type de logo.

![Réglage du ton, de la présence des images et de la durée dans Studio](docs/screenshots/studio-image-usage.png)

## Sparky, le compagnon de Studio

Sparky est une mascotte pixel-art qui accompagne les étapes : il réagit à la saisie, explique ce qu’il fait pendant une analyse et signale les erreurs et indications. Vous pouvez lui demander un conseil ; il peut alors vous guider jusqu’à un élément de l’écran. Après une période d’inactivité, il s’endort et se réveille quand vous revenez.

Personnalisez sa couleur, son chapeau et ses lunettes, ou masquez-le : ses messages restent alors dans la page. Les préférences se règlent dans le bouton « Sparky » de l’en-tête.

![Fenêtre de personnalisation de Sparky dans Studio](docs/screenshots/studio-sparky.png)

Le fonctionnement et les échanges entre le portail, Studio et l’extension sont décrits dans [`docs/architecture.md`](docs/architecture.md).

## StoryBoard : un script, une timeline, une vidéo

StoryBoard (`/gen/`) transforme un script scène par scène en storyboard. Partez d’une histoire préconstruite, dont l’exemple « météo (interactif) », ou rédigez le vôtre, puis générez le plan et les maquettes.

![Écran de saisie du script dans StoryBoard, avec les histoires préconstruites](docs/screenshots/storyboard-script.png)

La **timeline** affiche chaque scène avec sa durée et sa miniature. Une scène d’interaction (orange) propose des choix (par exemple Oui et Non) ; chaque sortie est un point sur le bord droit de la carte, libellé « choix → cible ». Glissez un point vers une carte pour créer le lien ; viser la carte suffit. Un clic droit ou la liste d’actions du panneau latéral donne les mêmes actions : éditer, régénérer la maquette, ajouter ou retirer une sortie, déplacer ou supprimer la scène.

![Timeline StoryBoard : scène de question, carte de choix Oui/Non et scènes reliées, avec le panneau d’actions](docs/screenshots/storyboard-timeline.png)

Les boutons « Générer » produisent trois résultats :

- **Vidéo** : `storyboard-<id>.mp4`, une vidéo linéaire.
- **HyperFrames** : `storyboard-hyperframes-<id>.mp4`, rendue avec la composition HyperFrames.
- **Interactif** : une archive `.zip` contenant `segment-N.mp4` pour chaque scène, `index.html` (lecteur avec les boutons de choix superposés aux boutons de la vidéo) et `story.json`. Les segments sont rendus avec HyperFrames, version épinglée dans `apps/sparkgen/package.json`.

Les sorties interactives doivent porter des noms de choix identifiés (ils ne peuvent pas rester « Choix 1 » ou « Choix 2 »). La maquette d’une scène interactive affiche ces libellés mot pour mot sur ses boutons. Si un libellé est introuvable à l’image finale (par exemple après une modification du libellé), la génération échoue avec « Choix introuvable dans la maquette » : régénérez la maquette de cette scène.

## Démarrage local

Prérequis : Node.js 24 et npm.

À la racine du dépôt :

```sh
npm ci
npm run dev
```

`npm run dev` démarre le portail ; son manifeste est généré à chaque démarrage.

Studio et StoryBoard se lancent derrière **Sparks**, qui porte la connexion GitHub unique. Copiez [`apps/sparks/.env.example`](apps/sparks/.env.example) vers `apps/sparks/.env` (identifiants de l’application OAuth GitHub, `SESSION_SECRET` aléatoire d’au moins 32 caractères, `PUBLIC_URL=http://localhost:5170`) et [`apps/studio/.env.example`](apps/studio/.env.example) vers `apps/studio/.env` (mêmes `SESSION_SECRET` et `PUBLIC_URL`, sans identifiants OAuth). StoryBoard utilise le même `SESSION_SECRET` (`apps/sparkgen/.env`). L’URL de callback de l’application OAuth est `http://localhost:5170/auth/callback`.

```sh
npm run sparks:dev
```

Cette commande démarre le gateway Sparks (API sur le port 3000), Studio (API 3001, Vite 5173) et StoryBoard (API 3002, Vite 5174). Ouvrez **http://localhost:5170** : l’accueil Sparks relaie `/studio/` et `/gen/` vers leurs interfaces. La génération utilise votre session GitHub Copilot.

Chaque app se lance aussi seule (`npm run studio:dev`, `npm run sparkgen:dev`), mais la connexion passe toujours par Sparks.

**Repli sans Copilot (Azure AI Foundry).** Si `FOUNDRY_ENDPOINT` est défini, les comptes autorisés voient un bouton « Paramètres » avec l’option « Utiliser le modèle de l’équipe (Foundry) » ; activée, elle s’applique à toutes les utilisations de l’IA de Studio. Tout tourne alors sur le déploiement `gpt-6-luna`, authentifié par l’identité managée de la Container App (rôle `Cognitive Services OpenAI User` sur la ressource Foundry), sans clé. Seuls les administrateurs (`STUDIO_ADMINS`) et les comptes ajoutés sur la page `#/admin` (liste JSON dans un blob, `FOUNDRY_ALLOWLIST_URL`) voient l’option ; une liste vide n’autorise personne.

### Extension de visite guidée

Dans ShowFlow, téléchargez l’extension, dézippez-la, puis dans Chrome ou Edge ouvrez `chrome://extensions` (ou `edge://extensions`), activez le mode développeur et choisissez « Charger l’extension non empaquetée ». En local, compilez d’abord l’extension. Pour la compiler avec une origine Studio donnée, définissez `STUDIO_ORIGINS` sur cette origine exacte, puis lancez :

```sh
npm run extension:build
npm run extension:test
```

Par défaut en développement, `STUDIO_ORIGINS` vaut `http://localhost:5170` (l’origine de Sparks). En production, c’est l’URL publique de Sparks : l’extension dépose ses captures sur `/ext/tours/:id`, relayé par le gateway vers Studio. Sous PowerShell, configurez-la avec `$env:STUDIO_ORIGINS='https://sparks.exemple.com'` avant le build. Après une modification, reconstruisez et rechargez l’extension.

## Ajouter un projet au portail

Créez un dossier dans `apps/teamspark/projects/`, ajoutez-y `project.md` et placez les médias référencés dans ce même dossier :

```yaml
---
title: Nom du projet
description: Résumé destiné à l’écran d’équipe.
team:
  - Prénom Nom
logo: logo.svg
images: []
video: brag.mp4
link: https://github.com/organisation/projet
duration: 20
status: Recherche de dev
---
```

`link`, affiché en QR code, accepte `http(s)://` ou `mailto:…?subject=…&body=…` (valeurs encodées en URL). `status` est facultatif, texte libre de 40 caractères maximum. `npm run manifest` valide les fiches, copie leurs médias dans les assets publics et met à jour le manifeste.

## Build et tests

```sh
npm run build
npm test
npm run build -w apps/studio
npm test -w apps/studio
npm run extension:build
npm run extension:test
npm run sparks:build
npm run sparks:test
npm run sparkgen:test
```

Les conteneurs se construisent depuis la racine. Studio et StoryBoard partagent l’image de base `docker/base.Dockerfile` (Chrome headless, ffmpeg, Hyperframes et ses skills) :

```sh
docker build -f docker/base.Dockerfile -t teamspark-base docker
docker build -f apps/sparks/Dockerfile -t teamspark-sparks .
docker build -f apps/studio/Dockerfile -t teamspark-studio .
docker build -f apps/sparkgen/Dockerfile -t teamspark-sparkgen .
```

L’image Studio inclut LibreOffice et Poppler pour la conversion des documents PowerPoint, Word et PDF.

## Déploiement

Deux environnements (dev et production), trois Container Apps chacun, et une seule image par version : chaque merge sur `main` est déployé en dev, et publier une GitHub Release `vX.Y.Z` promeut les mêmes images en production après approbation. Détails, mise en place et retour arrière : [`docs/release.md`](docs/release.md).

La CI (`ci.yml`, sur chaque pull request et sur `main`) exécute les tests de tous les workspaces, le typecheck de l’extension et les builds. Les apps se déploient indépendamment (`deploy-app.yml`) ; un changement dans `packages/**` les concerne toutes. Studio et StoryBoard partagent l’image de base `docker/base.Dockerfile`, reconstruite seulement quand ce fichier change.
- **Sparks** (`teamspark-sparks`) : seule app avec l’ingress public. Elle porte `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `SESSION_SECRET`, `PUBLIC_URL` (son URL publique), `STUDIO_URL` et `GEN_URL` (URL interne des deux autres apps).
- **Studio** et **StoryBoard** : ingress interne à l’environnement Container Apps. Elles ne reçoivent que `SESSION_SECRET` (identique à Sparks) ; plus aucun identifiant OAuth. `PUBLIC_URL` de Studio est l’URL publique de Sparks.
- L’URL de callback de l’application OAuth GitHub est `<PUBLIC_URL de Sparks>/auth/callback`.
