# TeamSpark

**Les initiatives de l’équipe, en lumière.** TeamSpark rassemble les projets internes dans un portail plein écran et fournit un Studio pour préparer leurs fiches de présentation et leurs vidéos.

## Portail d’équipe

Le portail affiche les projets en rotation sur un canevas 16:9 : description, équipe, captures ou vidéo, puis QR code vers le projet.

![Écran du portail TeamSpark présentant un projet](docs/screenshots/teamspark-portal.png)

## Studio de création

Studio permet d’importer un dépôt GitHub ou Azure DevOps, ou de saisir un projet à la main. Il prépare `project.md`, un logo et une vidéo Brag. En saisie manuelle, les cinq tons prédéfinis disposent chacun d’un aperçu vidéo avant génération.

![Formulaire Studio avec l’aperçu vidéo Cyberpunk](docs/screenshots/studio-tone-preview.png)

Un troisième parcours part d’une présentation PowerPoint : Studio convertit le `.pptx` en images (LibreOffice et poppler), l’IA lit le texte, les notes et les slides, préremplit la fiche et propose les slides à montrer ; la vidéo Brag est ensuite générée comme pour les autres parcours. Ce parcours exige `libreoffice-impress` et `poppler-utils` (présents dans l’image Docker ; à installer pour un test local). Pour le test d’intégration de la conversion : `STUDIO_TEST_PPTX=chemin/deck.pptx npm test -w apps/studio`.

Un quatrième parcours (SrcFlow) analyse un dossier de code local, souvent `src`. Le navigateur lit le dossier (sélecteur de dossier ; Chrome ou Edge recommandés pour les gros dossiers), n’ouvre jamais les dossiers de build ou de dépendances (`bin`, `obj`, `Debug`, `Release`, `dist`, `node_modules`, `.git`…, casse ignorée), exclut les fichiers secrets (`.env`, clés, `appsettings.*.json`) et les binaires, puis envoie un zip à `POST /api/analyze-folder`. Le serveur re-filtre le zip avec les mêmes règles (`apps/studio/server/repo.mjs`, qui fait foi ; copie côté web dans `folderScan.ts`) et applique les mêmes limites que pour un dépôt : 3 000 fichiers, 150 Ko par fichier, 16 Mo au total (les fichiers proches de la racine, README et manifestes passent d’abord). Aucun chemin n’est lu côté serveur, donc le parcours fonctionne aussi sur Studio déployé. Le code retenu est transmis aux modèles pendant l’analyse.

## Extension « Je vous montre »

`apps/extension` est une extension Chrome/Edge (Manifest V3) qui enregistre une visite guidée d’un site et l’envoie à Studio. Les valeurs des champs mot de passe et des champs sensibles ne sont jamais enregistrées, mais **les captures ne sont pas masquées** : elles montrent tout ce qui est visible à l’écran (y compris un mot de passe affiché). Les valeurs saisies dans les autres champs et le texte des éléments cliqués sont envoyés tels quels (le serveur applique ensuite un second masquage par motifs), et le contenu est transmis aux modèles pendant l’analyse. Relisez donc la visite et floutez ce qui doit l’être dans Studio, et choisissez le bon onglet dans le sélecteur de partage de Chrome.

Limites : un seul onglet est enregistré (iframes ignorées ; les nouveaux onglets et les redirections vers une autre origine ne sont pas suivis), pour 30 minutes, 60 captures et 5 000 événements au plus. L’origine de Studio doit correspondre exactement à `STUDIO_ORIGINS` (`localhost` n’est pas `127.0.0.1`). Ne réduisez aucune des deux fenêtres (site et contrôle) pendant l’enregistrement.

```sh
STUDIO_ORIGINS=https://studio.exemple.com npm run extension:build
npm run extension:test
```

Sous PowerShell : `$env:STUDIO_ORIGINS='https://studio.exemple.com'` puis `npm run extension:build`. Par défaut (développement), `STUDIO_ORIGINS` vaut `http://localhost:5173,http://localhost:3001`.

Pour la charger : Chrome ou Edge → `chrome://extensions` → mode développeur → « Charger l’extension non empaquetée » → dossier `apps/extension/dist`. Après une modification, reconstruire puis recharger l’extension.

À l’étape « Visite guidée », quand l’extension est introuvable, Studio propose un bouton « Télécharger l’extension » (`GET /api/extension.zip`). Le zip contient le dernier build et un manifeste réécrit pour l’origine de ce Studio (`PUBLIC_URL`, sinon l’origine de la requête) ; l’image Docker construit l’extension, et en local il faut d’abord lancer `npm run extension:build`.

## Applications

- `apps/teamspark` — portail d’affichage React/Vite. Son manifeste est généré à partir de `apps/teamspark/projects/`.
- `apps/studio` — interface React/Vite et API Hono pour l’import, l’analyse et la génération.
- `apps/extension` — extension Chrome/Edge qui enregistre une visite guidée d’un site pour Studio.
- `docs/screenshots` — captures intégrées à cette présentation.

## Démarrage local

Prérequis : Node.js 24 et npm.

À la racine du dépôt :

```sh
npm ci
npm run dev
```

Le portail est servi par Vite. Le manifeste est régénéré à chaque démarrage.

Pour Studio, copier `apps/studio/.env.example` vers `apps/studio/.env`, renseigner les identifiants d’une application OAuth GitHub et définir une clé `SESSION_SECRET` aléatoire d’au moins 32 caractères. L’URL de callback GitHub doit correspondre à `PUBLIC_URL` et se terminer par `/auth/callback`.

Puis lancer dans un autre terminal :

```sh
npm run studio:dev
```

Studio démarre son API sur le port 3001 et son interface via Vite. Si le port web 5173 est déjà pris, Vite choisit un autre port : ajuster alors `PUBLIC_URL` et l’URL de callback OAuth en conséquence. La génération utilise votre session GitHub Copilot.

## Ajouter un projet

Créer un dossier sous `apps/teamspark/projects/`, puis y ajouter un `project.md` avec les métadonnées du projet :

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

Placer les médias référencés dans ce même dossier. `link` (affiché en QR code) accepte `http(s)://` ou `mailto:…?subject=…&body=…` (valeurs encodées en URL). `status` est facultatif (texte libre, 40 caractères max) : il s’affiche en bandeau sur la fiche. `npm run manifest` valide les fiches, copie leurs médias dans les assets publics et met à jour `manifest.json`.

## Build et tests

```sh
npm run build
npm test
npm run build -w apps/studio
npm test -w apps/studio
```

Le conteneur Studio peut être construit depuis la racine avec :

```sh
docker build -f apps/studio/Dockerfile -t teamspark-studio .
```
