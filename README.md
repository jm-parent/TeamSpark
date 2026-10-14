# TeamSpark

**Les initiatives de l’équipe, en lumière.** TeamSpark réunit un portail d’équipe et un Studio qui transforme une idée, un dépôt, une présentation, une visite ou du code en fiche projet et vidéo de présentation.

## Le portail d’équipe

Le portail plein écran fait défiler les initiatives sur un canevas 16:9 : description, équipe, captures ou vidéo, statut et QR code pour découvrir le projet ou le contacter.

![Le portail TeamSpark présente un projet sur grand écran](docs/screenshots/teamspark-portal-new.png)

## Studio : cinq parcours pour raconter un projet

Choisissez le parcours qui correspond aux informations dont vous disposez. Chaque parcours prépare la même fiche à relire et compléter avant de régler la vidéo.

![Studio propose cinq parcours : dépôt, saisie guidée, PowerPoint, visite guidée et dossier local](docs/screenshots/studio-parcours.png)

### TechFlow — partir d’un dépôt

Importez un dépôt GitHub ou Azure DevOps. Studio récupère le README et les métadonnées ; une analyse du code par l’IA est proposée en option. Les champs préremplis restent modifiables.

### GenFlow — décrire l’initiative

Sans dépôt, répondez aux étapes guidées. Des exemples préremplis aident à démarrer ; vous pouvez ajouter vos propres captures et choisir ou importer un logo.

### PPTFlow — partir d’un PowerPoint

Importez un fichier `.pptx` (30 Mo maximum ; jusqu’à 40 diapositives rendues). Studio analyse le texte, les notes et les diapositives, puis préremplit la fiche et propose des diapositives pour la vidéo. La sélection et les légendes peuvent être ajustées avant la génération. **Le contenu de la présentation est transmis aux modèles GitHub Copilot pour l’analyse.** La conversion nécessite LibreOffice Impress et Poppler ; ils sont inclus dans l’image Docker.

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

## Démarrage local

Prérequis : Node.js 24 et npm.

À la racine du dépôt :

```sh
npm ci
npm run dev
```

`npm run dev` démarre le portail ; son manifeste est généré à chaque démarrage.

Pour Studio, copiez [`apps/studio/.env.example`](apps/studio/.env.example) vers `apps/studio/.env`. Renseignez les identifiants d’une application OAuth GitHub, une clé `SESSION_SECRET` aléatoire d’au moins 32 caractères et `PUBLIC_URL` avec l’adresse affichée par Vite. L’URL de callback de l’application OAuth doit correspondre à `PUBLIC_URL` et se terminer par `/auth/callback`.

Dans un autre terminal :

```sh
npm run studio:dev
```

Studio démarre son interface Vite et son API (port 3001 par défaut). Si le port web 5173 est déjà pris, Vite en choisit un autre : mettez alors à jour `PUBLIC_URL` et l’URL de callback OAuth. La génération utilise votre session GitHub Copilot.

**Repli sans Copilot (Azure AI Foundry).** Si `FOUNDRY_ENDPOINT` est défini, les comptes autorisés voient un bouton « Paramètres » avec l’option « Utiliser le modèle de l’équipe (Foundry) » ; activée, elle s’applique à toutes les utilisations de l’IA de Studio. Tout tourne alors sur le déploiement `gpt-6-luna`, authentifié par l’identité managée de la Container App (rôle `Cognitive Services OpenAI User` sur la ressource Foundry), sans clé. Seuls les administrateurs (`STUDIO_ADMINS`) et les comptes ajoutés sur la page `#/admin` (liste JSON dans un blob, `FOUNDRY_ALLOWLIST_URL`) voient l’option ; une liste vide n’autorise personne.

### Extension de visite guidée

Dans ShowFlow, téléchargez l’extension, dézippez-la, puis dans Chrome ou Edge ouvrez `chrome://extensions` (ou `edge://extensions`), activez le mode développeur et choisissez « Charger l’extension non empaquetée ». En local, compilez d’abord l’extension. Pour la compiler avec une origine Studio donnée, définissez `STUDIO_ORIGINS` sur cette origine exacte, puis lancez :

```sh
npm run extension:build
npm run extension:test
```

Par défaut en développement, `STUDIO_ORIGINS` vaut `http://localhost:5173,http://localhost:3001`. Sous PowerShell, configurez-la avec `$env:STUDIO_ORIGINS='https://studio.exemple.com'` avant le build. Après une modification, reconstruisez et rechargez l’extension.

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
```

Le conteneur Studio peut être construit depuis la racine :

```sh
docker build -f apps/studio/Dockerfile -t teamspark-studio .
```

L’image Docker inclut LibreOffice et Poppler pour la conversion des présentations PowerPoint.
