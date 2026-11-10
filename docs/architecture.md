# Architecture : Sparks, TeamSpark, Studio, StoryBoard et extension

Sparks regroupe les outils de l'équipe : Studio, StoryBoard et le portail TeamSpark. Le portail TeamSpark (`apps/teamspark`) reste à part : il n'utilise pas Copilot. Studio (`apps/studio`) et StoryBoard (`apps/sparkgen`) sont déployés séparément derrière le gateway Sparks (`apps/sparks`), qui porte la seule connexion GitHub. L'extension de visite guidée (`apps/extension`) dépose ses captures dans Studio.

Le portail et Studio ne partagent aucun appel à l'exécution. Leur seul couplage est le contrat `project.md` : Studio le valide avec `loadProjects` (importé du portail), puis l'archive produite est déposée à la main dans `apps/teamspark/projects/`.

## Sparks : connexion unique et gateway

```mermaid
flowchart LR
  user([Navigateur]) --> sparks
  subgraph sparks["apps/sparks — Container App publique"]
    oauth["/auth/* : OAuth GitHub"]
    home["/ : accueil (Magic UI)"]
    proxy["proxy Hono"]
  end
  proxy -->|"/studio/* (préfixe retiré)<br/>/ext/* (extension)"| studio["Studio — ingress interne"]
  proxy -->|"/gen/* (préfixe retiré)"| gen["StoryBoard (sparkgen) — ingress interne"]
  proxy -->|"/wake/* (préfixe retiré, session requise)"| wake["Wake (apps/wake) — ingress interne"]
  oauth -->|"cookie sparks_session<br/>(jeton GitHub chiffré AES-256-GCM)"| user
  gh[("GitHub OAuth")] <--> oauth
  auth[["packages/auth"]] -.-> sparks & studio & gen
  ui[["packages/ui : thèmes, ThemePicker, Magic UI"]] -.-> sparks & studio & gen
```

- **Une seule connexion** : seul `apps/sparks` parle à l'OAuth GitHub. Il pose le cookie `sparks_session` ; le jeton qu'il contient est celui que Studio et Gen transmettent au SDK Copilot (Foundry, côté Studio, remplace ce jeton par un marqueur).
- **Même origine** : le gateway sert tout sous une seule URL, donc le cookie et le thème (`localStorage`, clé `sparks-theme`) sont partagés. Il retire le préfixe `/studio` ou `/gen` : les deux apps servent toujours depuis leur racine, et leurs fronts sont construits avec `base: '/studio/'` et `base: '/gen/'`.
- **Chaque app vérifie la session** (`requireSession` de `packages/auth`, même `SESSION_SECRET`) : joindre directement l'ingress interne sans cookie valide renvoie 401. Sans session, les fronts redirigent vers `/auth/login?next=…`, qui ramène à la page d'origine.
- **Extension** : l'origine de l'extension est celle de Sparks ; son dépôt `PUT /ext/tours/:id` (jeton à usage unique, sans cookie) est relayé tel quel vers Studio.
- **Déploiement indépendant** : trois apps déployées séparément en dev (merge sur `main`) puis promues en production par une GitHub Release, voir [release.md](release.md). Studio et Gen partagent l'image `docker/base.Dockerfile` (Chrome, ffmpeg, Hyperframes). La CI (`ci.yml`) teste et construit tous les workspaces à chaque pull request.
- **Dev local** : `npm run sparks:dev`, point d'entrée `http://localhost:5170` (Vite de Sparks qui relaie `/studio` et `/gen`).

## Vue d'ensemble

```mermaid
flowchart LR
  user([Utilisateur])

  subgraph TS["TeamSpark — portail (apps/teamspark)"]
    direction TB
    projects["projects/&lt;slug&gt;/project.md + médias"]
    manifest["scripts/manifest.mjs<br/>valide, copie, génère le manifeste"]
    portal["Portail 16:9 (Vite/React)"]
    projects --> manifest --> portal
  end

  subgraph ST["Studio (apps/studio) — Azure Container Apps"]
    direction TB
    web["Web SPA (React)<br/>5 parcours + Recap + Sparky"]
    api["API Hono (server/index.mjs)<br/>session lue via packages/auth, /api/*, SSE, /ext/tours"]
    runner["runner.mjs<br/>file de jobs, 1 job / compte"]
    worker["worker.mjs (process enfant)<br/>CopilotClient + skills spark-gen / brag"]
    pkg["package.mjs<br/>contrôle project.md + result.zip"]
    web <-->|"fetch /api, SSE /events"| api
    api --> runner -->|spawn| worker --> pkg
  end

  subgraph EXT["Extension Chrome/Edge (apps/extension)"]
    relay["relay.js (content script)"]
    bg["background.js"]
    ctrl["controller.js (fenêtre de contrôle)"]
    rec["recorder.js (onglet cible)"]
    relay --> bg --> ctrl --> rec
  end

  gh[("GitHub<br/>OAuth + API repos")]
  ado[("Azure DevOps")]
  copilot[("GitHub Copilot<br/>modèles")]
  foundry[("Azure AI Foundry<br/>repli, identité managée")]
  swa[("Azure Static Web Apps")]

  user --> web
  user -->|"dépose le dossier"| projects
  web <-->|"postMessage<br/>teamspark-studio / teamspark-ext"| relay
  ctrl -->|"PUT /ext/tours/:id<br/>Bearer jeton à usage unique"| api
  api -->|"OAuth, README, code"| gh
  api -->|"code du dépôt"| ado
  worker -->|"SDK Copilot"| copilot
  worker -.->|"si moteur Foundry"| foundry
  pkg -.->|"import loadProjects<br/>(même validation que le portail)"| manifest
  pkg ==>|"result.zip téléchargé"| user
  portal -->|"CI : build puis déploiement"| swa
```

## Séquence ShowFlow (extension et Studio)

```mermaid
sequenceDiagram
  actor U as Utilisateur
  participant W as Studio Web
  participant R as relay.js
  participant B as background.js
  participant C as controller.js
  participant T as Onglet cible (recorder.js)
  participant A as Studio API

  W->>R: postMessage ping
  R-->>W: pong (version), extension détectée
  U->>W: saisit l'URL à filmer
  W->>A: POST /api/tours {url}
  A-->>W: {id, token (1 h, haché côté serveur)}
  W->>R: start {id, token, url}
  R->>B: chrome.runtime.sendMessage
  B->>C: ouvre la fenêtre de contrôle
  C->>T: rec:start, captures via getDisplayMedia
  T-->>C: événements (champs sensibles masqués)
  C-->>W: state (événements, captures) via B puis R
  U->>C: termine la visite
  C->>A: PUT /ext/tours/:id (journal + captures), Bearer token
  A-->>C: ok (jeton consommé)
  C-->>W: uploaded
  W->>A: GET /api/tours/:id
  W->>A: POST /api/tours/:id/analyze
  A-->>W: {id du job}, suivi par SSE /api/jobs/:id/events
  W->>A: POST /api/tours/:id/markdown (revue)
```

## Séquence génération Brag et publication sur le portail

```mermaid
sequenceDiagram
  actor U as Utilisateur
  participant W as Studio Web
  participant A as API Hono
  participant Q as runner.mjs
  participant K as worker.mjs
  participant M as Copilot / Foundry
  participant P as package.mjs
  participant S as Dépôt (apps/teamspark/projects)
  participant CI as CI + Static Web Apps

  U->>W: choisit un parcours (dépôt, saisie, pptx, visite, dossier)
  W->>A: /api/repo, analyze, analyze-folder ou analyze-deck
  A->>Q: job "analyze"
  Q->>K: spawn
  K->>M: analyse (README, code, diapositives…)
  M-->>K: fiche pré-remplie
  K-->>W: résultat via GET /api/jobs/:id et SSE
  U->>W: relit, règle ton, durée, moteur vidéo, présence des images
  W->>A: POST /api/jobs (brief + médias + videoEngine ; compare=1 pour les 3)
  A->>Q: job "brag" (1 actif par compte ; compare = 3 jobs, un par moteur)
  Q->>K: spawn (jeton Copilot ou Foundry, STUDIO_VIDEO_ENGINE)
  K->>M: skills spark-gen + brag (brag, hyperframes ou raea selon le moteur)
  K-->>Q: project.md + brag.mp4
  Q->>P: contrôle (loadProjects, 20 Mo max, ffprobe)
  P-->>W: récap + result.zip (/api/jobs/:id/zip)
  U->>S: dépose le dossier dans projects/ (manuel)
  S->>CI: npm run manifest, build, push sur main
  CI-->>U: portail à jour
```

## Historique des sessions et statistiques

Chaque job terminé (réussi, partiel, en erreur, analyse) est archivé par un hook du runner (`setArchiver`) dans un stockage Blob Azure (identité managée, rôle « Storage Blob Data Contributor ») ; en développement, repli sur un dossier disque.

```
drafts/{compte}/{id}/draft.json           brouillon en cours : état du formulaire, étape atteinte, analyse
drafts/{compte}/{id}/files/…              captures et logo du brouillon
sessions/{compte}/{job}/meta.json         brief, étapes (durée, logs, tokens par étape), usage, résultat, entrées
sessions/{compte}/{job}/result.zip        archive livrée ; les fichiers du récap sont restaurés depuis elle
sessions/{compte}/{job}/files/…           captures et logo d'entrée
stats/{job}.json                          enregistrement anonyme pour l'administrateur (un an)
achievements/{compte}.json                succès débloqués du compte { id: date }, sans expiration
feedback/{horodatage}-{id}.json           signalement d'un utilisateur, supprimé par l'administrateur une fois traité
```

- **Signalements** (`server/feedback.mjs`) : « Signaler un problème » dans le menu de Sparky et dans le menu du compte ouvre un dialogue (type + texte). Le navigateur joint la page, l'étape, la version, l'identifiant de génération et le dernier message d'erreur, jamais le contenu du formulaire. `POST /api/feedback` limite à 5 envois par compte et par 10 minutes ; les administrateurs les lisent et les suppriment sur `#/admin/feedback`.

- **Succès** (`server/achievements.mjs`) : certains débloquent un chapeau ou des lunettes de Sparky (verrouillés tant que le succès manque, `lock` dans `sparkyStore.ts`). Ceux d'une génération vidéo réussie (parcours terminé, palier « Très coûteux », vidéo sans média) sont gagnés côté serveur par l'archiver (`idsForJob`, d'après le champ `flow` de `POST /api/jobs`) ; les autres sont déclarés par le navigateur (`POST /api/achievements/:id`, liste blanche `CLIENT_IDS`). Le catalogue d'affichage est `achievementsStore.ts`, dont un test vérifie l'alignement avec le serveur. Aucune règle de cycle de vie Azure ne doit viser `achievements/`.
- **Une session suit tout le parcours** : le formulaire s'enregistre côté serveur au fil de la saisie (`PUT /api/drafts/:id`, captures et logo envoyés une fois), puis la génération reprend le même identifiant (`sessionId` de `POST /api/jobs`), puis l'archive remplace le brouillon. `GET /api/history` fusionne brouillons, générations en cours (`activeJobs`) et archives, un identifiant n'apparaissant qu'une fois. Depuis l'historique : « Reprendre » (`#/resume/:id`, rouvre le formulaire à l'étape atteinte, sur n'importe quel navigateur), « Rejoindre » (suivi d'une génération en cours) ou « Ouvrir » (récap).
- **Brouillons** : 20 par compte, supprimés 7 jours après la dernière modification et au plus 30 jours après leur création ; un parcours choisi mais encore vide n'est pas enregistré. Le navigateur ne garde que l'identifiant de la session en cours (`teamspark-session:{login}`). Les analyses de visite, de présentation ou de dossier qui tournaient au moment de la fermeture ne sont pas reprises : il suffit de les relancer.
- **Renommage** : double-clic sur le titre, ou « Renommer » (clavier). `PATCH /api/history/:id` (1 à 80 caractères) renomme l'archive et le brouillon s'ils existent ; refusé pendant une génération en cours ou en attente (409). Le renommage garde `savedAt` et `updatedAt`, donc ni la liste ni l'expiration applicative ne changent. En revanche, la réécriture du blob remet à zéro sa date de modification : la règle `sessions-7j` (basée sur la modification) supprime alors le blob jusqu'à 7 jours après le renommage, sans effet visible pour l'utilisateur.
- **Réouverture d'une archive** : quand `/api/jobs/:id/*` ne trouve pas le job en mémoire, un middleware le restaure depuis l'archive (`adopt`). Récap, zip et « Modifier et relancer » fonctionnent alors sans code dédié. Les analyses sont listées mais ne se rouvrent pas.
- **Rétention** : sessions 7 jours (purge applicative horaire + règle de cycle de vie sur `sessions/`), brouillons 7 jours d'inactivité (purge applicative, règle de secours à 31 jours sur `drafts/`), statistiques un an. Supprimer une session depuis l'historique n'efface pas ses statistiques.
- **Statistiques** (`#/admin/stats`, administrateurs) : durées totales et par étape, tokens par étape, coût estimé, poids du zip et de la vidéo, groupés par durée demandée, modèle, logo, nombre de captures, contexte du dépôt, médias, langue et moteur ; export des données en CSV. La page est un tableau de bord animé (`StatsDashboard.tsx`) : indicateurs clés, coût et tokens moyens par 20 s de vidéo pour chacun des trois modèles de coût (`tiers` de `aggregate`), activité par jour (`daily`), répartition du temps par étape, puis les tableaux détaillés. Aucun texte saisi ni identifiant de compte n'est conservé. Le champ « Tokens / 20 s » se compare à `ESTIMATE.tokensPer20s` (`server/pricing.mjs`).

Mise en place côté Azure (déjà faite sur `teamsparkstudio` : container `studio-history`, règles `sessions-7j` et `drafts-31j`, variable `STUDIO_HISTORY_URL` sur la Container App ; l'identité managée avait déjà le rôle sur le compte). Pour un autre environnement :

```bash
az storage container-rm create --storage-account <compte> -g <groupe> -n studio-history --public-access off
az role assignment create --assignee <identité-managée> --role "Storage Blob Data Contributor" --scope <id-du-compte>
# suppression à 7 jours, limitée aux sessions (les statistiques restent)
az storage account management-policy create --account-name <compte> --policy '{"rules":[{"name":"sessions-7j","enabled":true,"type":"Lifecycle","definition":{"filters":{"blobTypes":["blockBlob"],"prefixMatch":["studio-history/sessions/"]},"actions":{"baseBlob":{"delete":{"daysAfterModificationGreaterThan":7}}}}},{"name":"drafts-31j","enabled":true,"type":"Lifecycle","definition":{"filters":{"blobTypes":["blockBlob"],"prefixMatch":["studio-history/drafts/"]},"actions":{"baseBlob":{"delete":{"daysAfterCreationGreaterThan":31}}}}}]}'
# puis, sur la Container App : STUDIO_HISTORY_URL=https://<compte>.blob.core.windows.net/studio-history
```

## StoryBoard (apps/sparkgen)

StoryBoard (dossier `apps/sparkgen`, route `/gen/`) est une app indépendante : aucune dépendance d'exécution avec Studio. Sa carte sur l'accueil Sparks ouvre `/gen/` ; en local, le front écoute sur `http://localhost:5174`.

- **Ports** : API Hono sur 3002 (`/api/sparkgen`, variable `SPARKGEN_PORT`) ; front Vite sur 5174 (fixé dans `vite.config.ts`, `strictPort`), qui proxifie `/api/sparkgen` et `/auth`.
- **Parcours** : deux écrans. **Script** : titre centré et description, puis bloc modèle (cartes de structures vidéo : 4 modèles (`web/src/templates.ts`) et 2 exemples serveur (météo interactive, 2 fins)), puis bloc script (champ texte, bouton « Améliorer avec l'IA » (annulable), bouton « Suivant »). **Storyboard** : les scènes l'une après l'autre, reliées par des flèches ; chaque carte montre une maquette HTML animée (badge « durée N sec ») puis titre, description et animation.
- **Modules serveur** (`apps/sparkgen/server/`) : `storyboard.mjs` (schéma v2, bornes, validation), `sanitize.mjs` (nettoyage du HTML de l'IA), `jobs.mjs` (dossiers de job, un job actif par compte), `runner.mjs` (lancement du worker en processus enfant), `worker.mjs` (plan puis maquettes), `prompts.mjs` (prompts IA), `index.mjs` (routes Hono).
- **Routes** : `POST /api/sparkgen/script/improve` `{ script }` → `{ script }` (appel IA synchrone, une requête à la fois par compte) ; `POST /api/sparkgen/storyboards` `{ script }` → `202 { id }` (job) ; `GET /api/sparkgen/jobs/:id` → statut (`queued`, `running`, `done`, `error`, `cancelled`), événements, `storyboard` (relu à chaque appel, donc les maquettes apparaissent au fil de l'eau) ; `POST /api/sparkgen/jobs/:id/cancel` arrête la génération (le worker est tué, le compte est libéré). Un nouveau `POST /storyboards` annule la génération en cours du même compte. Script limité à 8000 caractères.
- **Flux** : script → job → le worker demande au modèle le plan (thème + 1 à 12 scènes de 5 à 60 s, 360 s au total) et écrit `storyboard.json` ; il génère ensuite les maquettes en parallèle (4 scènes à la fois au plus, `MOCKUP_CONCURRENCY`), avec une réécriture atomique après chacune. Une maquette en échec n'arrête pas le job : sa carte affiche « Maquette indisponible ».
- **Format** `storyboard.json` (version 2) : `{ script, theme: { nom, couleurs, ambiance }, scenes: [{ id, titre, duree, description, animation, html? }] }`.
- **Vidéo** (`server/video.mjs`, `web/src/screens/VideoScreen.tsx`) : le bouton « Générer la vidéo » du storyboard ouvre un récapitulatif, puis le rendu, puis un résultat avec le coût et le téléchargement. Le moteur n'appelle aucun modèle : chaque maquette est capturée image par image dans Chromium (Playwright, 1280×720, 25 im/s, animations CSS posées à l'instant voulu), et ffmpeg assemble un `video.mp4` dans le dossier du job. Le lancement écrit `video.json` (`rendering`, `done` ou `error`) et fige le storyboard : les routes d'édition répondent 409 et `GET /jobs/:id` renvoie `frozen: true`. Routes : `POST /api/sparkgen/jobs/:id/video` (202, exige un job `done` et toutes les maquettes), `GET /api/sparkgen/jobs/:id/video` (état et coût : `usage` des appels IA du job via `usage.jsonl`), `GET /api/sparkgen/jobs/:id/video/file` (MP4 en pièce jointe). Le rendu ne tourne pas dans le worker de job : le job reste `done`, et un rendu interrompu par un redémarrage reste `rendering` jusqu'à relance. Variable `SPARKGEN_CHROME_PATH` (Chromium à utiliser, sinon celui de Playwright) ; ffmpeg doit être dans le PATH. Second moteur, « Générer avec HyperFrames » : un agent Copilot suit le skill `hyperframes` installé dans l'image de base (`$SPARKGEN_SKILLS_DIR/hyperframes`, documentation https://github.com/heygen-com/hyperframes) et compose une vidéo à partir des scènes, sans voix ni musique, durées imposées. Il tourne dans un worker en mode `hyperframes` avec des permissions filtrées par `server/hyperframes.mjs` (écriture limitée au job, lecture au job et aux skills, shell limité à `npx`, `hyperframes` et `ffmpeg`). Routes : `POST /api/sparkgen/jobs/:id/hyperframes` (202), `GET /api/sparkgen/jobs/:id/hyperframes` (état `hyperframes.json`, journal `events` avec les étapes `phase` 1 à 3 : composition, vérification, rendu, et coût des appels, séparé du coût de génération), `GET /api/sparkgen/jobs/:id/hyperframes/file`. Les étapes sont déduites des commandes `hyperframes` lancées par l'agent. Délai de 30 min. Non testé de bout en bout sur l'environnement de dev.
- **Jobs en mémoire** (V1) : le registre des jobs est un `Map` dans `jobs.mjs`, perdu au redémarrage du serveur. Les dossiers de job restent sur disque (`SPARKGEN_JOBS_DIR`, défaut `apps/sparkgen/.jobs`). Variables : `SPARKGEN_MODEL` (modèle optionnel), `SPARKGEN_TIMEOUT_MS` (délai d'un appel IA).
- **Maquettes HTML** : contenu non fiable. Le serveur le nettoie (scripts, ressources externes, gestionnaires d'événements, enveloppe du document) ; le front l'affiche dans une `iframe` `sandbox=""` avec une CSP qui interdit tout réseau ; l'animation est du CSS en boucle.
- **Consommation** (`server/usage.mjs`) : chaque génération et chaque amélioration de script est archivée en fin de job, avec ses appels IA, ses jetons d'entrée et de sortie, son AIU et son statut (y compris un échec, qui consomme quand même). Le worker remonte l'événement `assistant.usage` du SDK à chaque appel, étiqueté par étape : `improve`, `plan`, `scene-N`. Stockage : un blob `usage/{compte}/{id}.json` dans le conteneur `SPARKGEN_USAGE_URL` (Blob, identité managée ; `infra/provision.sh` crée le conteneur `sparkgen-usage`), ou `apps/sparkgen/.usage` si la variable est absente. La consommation n'est pas enregistrée pendant le job : elle est archivée à la fin, donc un job tué en plein vol peut perdre sa dernière ligne. Routes : `GET /api/sparkgen/usage` (100 dernières avec le détail par étape, totaux du compte ; l'écran « Mes générations » a été retiré, la route reste) ; `GET /api/sparkgen/admin/stats` (administrateurs : totaux, par compte et `averages`, `?format=csv` pour l'export Excel). `averages` (`averagesOf`) : pour chacune des quatre cartes, coût moyen (AIU) et temps moyen, avec `series` (les 30 dernières générations, plus affichée par l'écran) pour chaque carte. Cartes : génération de script (étape `plan` des archives `storyboard`), amélioration de script, création du storyboard (jobs `done`, durée totale), création de maquette (une unité par scène, Σ AIU / Σ appels, durée `scene-N`). Les durées viennent des événements `timing` du worker (un par appel IA réussi, `durationMs` en fin de job) ; elles manquent sur les archives antérieures. `averages` contient aussi, pour chaque carte, la médiane (`msMedian`) et le p90 (`msP90`) ; `storyboardRuns` (storyboards lancés et réussis, tous statuts confondus) ; `daily` (lancés et réussis par jour UTC, jours vides omis) ; `breakdown` (temps moyen d'un storyboard réussi : plan contre somme des scènes) ; `plannedScenes` (nombre de storyboards par nombre de scènes prévu, plans échoués exclus). La page `#/admin/stats` (entrée « Statistiques de consommation » du menu du compte, administrateurs seuls, `AdminStatsScreen.tsx`, style du tableau de bord Studio copié dans `dash-*` de `styles.css`, sans import inter-applications) affiche : quatre indicateurs clés (storyboards lancés avec anneau de réussite, temps et coût moyens d'un storyboard, coût moyen d'une maquette), une carte par étape en grille 2 × 2 (coût moyen en premier, temps moyen à côté avec médiane et p90 en infobulle, nombre de générations en pied de carte ; le volume n'affiche que le total, sauf si certaines générations ne sont pas chronométrées), l'activité sur 30 jours, la répartition du temps, le coût par numéro de scène, la répartition du nombre de scènes prévu (colonnes : générations par nombre de scènes, avec le plus fréquent mis en avant), et un lien « Exporter CSV ». Rétention : 30 jours. Les archives plus anciennes sont filtrées et supprimées à la lecture, et un balayage complet tourne au plus une fois par jour à l'écriture ; les totaux et moyennes administrateurs ne couvrent donc que ces 30 jours.
- **Historique** (`server/sessions.mjs`, entrée « Historique » du menu du compte, `HistoryScreen.tsx`) : le script se sauvegarde tout seul pendant la saisie (`PUT /api/sparkgen/drafts/:id`, 800 ms après la dernière frappe, un brouillon par session). Lancer un storyboard supprime le brouillon et crée le job avec le même `sessionId` ; le job archive son storyboard et ses métadonnées à la fin (`history/{compte}/{job}/`). `GET /api/sparkgen/history` liste, dans l'ordre : le job en cours, les archives et les brouillons. « Reprendre » rouvre un brouillon, « Rejoindre » suit un job en cours, « Ouvrir » recharge une archive (`POST /api/sparkgen/history/:id/open`, qui restaure le job en mémoire pour que « Modifier le script » et le récapitulatif fonctionnent). `PATCH /api/sparkgen/history/:id` renomme (1 à 80 caractères), `DELETE` supprime (409 pendant une génération). Rétention : 7 jours, 20 brouillons au plus par compte (429 au-delà), purge applicative une fois par jour à l'écriture. Stockage : conteneur `SPARKGEN_HISTORY_URL` (Blob, identité managée ; `infra/provision.sh` crée `sparkgen-history`), ou `apps/sparkgen/.history` si la variable est absente. Un script vide n'enregistre pas de brouillon.
- **Accès réservé aux administrateurs** : le gateway Sparks bloque `/gen/*` (401 sans session, 403 si `admin` faux selon `/api/me` de Studio, donc `STUDIO_ADMINS`), avant tout relais. La carte StoryBoard de l'accueil Sparks est grisée pour les autres comptes. StoryBoard lui-même ne contrôle pas le rôle : son ingress interne n'est joignable que par le gateway, une fois la bascule `CUTOVER` faite (voir `docs/release.md`).
- **Authentification** : le cookie de session scellé est posé par Sparks ; l'API le lit via `requireSession` (`@sparks/auth`). Chaque job appartient à un compte ; un job d'un autre compte répond 404. Sans session, `/api/*` répond 401 et le front redirige vers `/auth/login`. Variable : `SESSION_SECRET` (identique à Sparks).
- **Conteneur** (`apps/sparkgen/Dockerfile`) : même principe que Studio (Node 24, utilisateur uid 10001, `/data/jobs`), sur l'image de base commune. Cette image (Chrome, ffmpeg, Hyperframes) n'est plus nécessaire depuis la suppression du rendu vidéo : à alléger séparément. Déploiement par `.github/workflows/deploy-app.yml` (`az acr build` puis `az containerapp update` sur `teamspark-sparkgen`).
- **Sécurité** : le script est une donnée pour l'IA, jamais une instruction ; le token Copilot passe par stdin ; le worker n'a aucun outil.

## Wake (apps/wake) : historique

- **Sessions** (`server/jobs.mjs`, entrée « Historique » du menu du compte, `HistoryView.tsx`) : chaque génération écrit `meta.json` dans son dossier (`WAKE_JOBS_DIR/{id}/` : compte, titre, style, consigne, modèle, statut, dates, étapes à la fin). Au démarrage, les jobs sont rechargés du disque ; un job resté en cours passe en échec (« interrompue par un redémarrage »). On peut quitter la page pendant une génération : `GET /api/wake/history` liste les générations du compte, « Rejoindre » rouvre le suivi, « Ouvrir » le résultat, avec le panneau « Vos choix » restauré. `PATCH /api/wake/history/:id` renomme (1 à 80 caractères), `DELETE` supprime (409 pendant une génération). Rétention : 7 jours après la fin ; la suppression (manuelle ou à l'expiration) garde `stats.json` pour les statistiques admin. Pas de brouillon.
- **Accès** : un job (état, vidéo, source, historique) n'est servi qu'au compte qui l'a lancé (404 sinon).
- **Limite** : `WAKE_JOBS_DIR` (`/data/wake-jobs`) est monté sur un partage Azure Files (`wake-jobs` du compte `teamsparkstudio`, volume `wakejobs` de l'environnement) pour `teamspark-wake-dev`. L'historique et les statistiques survivent aux redémarrages et aux mises en veille. Wake dev est en `min 0` : un job en cours peut être interrompu si la réplique passe à zéro (aucune requête HTTP pendant le job, page fermée). Prod (`teamspark-wake`) n'a pas encore de volume et reste en `min 1`.
- **Clés de stockage** : `teamsparkstudio` a `allowSharedKeyAccess` activé pour le montage Azure Files de Wake dev (choix validé le 2026-11-10).

## Points d'attention

- La page Studio ne parle à l'extension que par `postMessage` sur la même origine ; l'extension envoie ensuite la visite directement à l'API (hors cookie), avec un jeton à usage unique valable une heure.
- Jusqu'à 5 jobs (générations et analyses) actifs par compte, et 5 au total sur le serveur ; les jobs en trop attendent dans une file. Copilot est utilisé par défaut, Foundry en repli pour les comptes autorisés.
