# Architecture : TeamSpark, Studio et extension

Le portail TeamSpark (`apps/teamspark`), Studio (`apps/studio`) et l'extension de visite guidée (`apps/extension`) ne partagent aucun appel à l'exécution entre le portail et Studio. Leur seul couplage est le contrat `project.md` : Studio le valide avec `loadProjects` (importé du portail), puis l'archive produite est déposée à la main dans `apps/teamspark/projects/`.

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
    api["API Hono (server/index.mjs)<br/>auth, /api/*, SSE, /ext/tours"]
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
  U->>W: relit, règle ton, durée, présence des images
  W->>A: POST /api/jobs (brief + médias)
  A->>Q: job "brag" (1 actif par compte)
  Q->>K: spawn (jeton Copilot ou Foundry)
  K->>M: skills spark-gen + brag (Hyperframes)
  K-->>Q: project.md + brag.mp4
  Q->>P: contrôle (loadProjects, 20 Mo max, ffprobe)
  P-->>W: récap + result.zip (/api/jobs/:id/zip)
  U->>S: dépose le dossier dans projects/ (manuel)
  S->>CI: npm run manifest, build, push sur main
  CI-->>U: portail à jour
```

## Points d'attention

- La page Studio ne parle à l'extension que par `postMessage` sur la même origine ; l'extension envoie ensuite la visite directement à l'API (hors cookie), avec un jeton à usage unique valable une heure.
- Un seul job de génération est actif par compte ; Copilot est utilisé par défaut, Foundry en repli pour les comptes autorisés.
