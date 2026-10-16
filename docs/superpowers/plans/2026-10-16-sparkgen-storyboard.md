# SparkGen : storyboard éditable puis rendu — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Créer l'app indépendante `apps/sparkgen` : formulaire multi-entrées (pptx, docx, images, texte) → storyboard généré par IA → éditeur en liste de cartes → validation → rendu vidéo qui suit le storyboard figé. La carte SparkGen de Studio ouvre l'app.

**Architecture :** Serveur Hono avec un runner à un job par compte, qui lance un worker en processus enfant (protocole stdin/stdout JSON lignes, comme Studio). Le worker a deux modes (`storyboard`, `render`). Le JSON validé côté serveur (`storyboard.json`) est le seul état partagé entre l'éditeur et le rendu. Le code de Studio est copié, sans import.

**Tech Stack :** Node 24 (ESM, `node:test`), Hono, fflate, `@github/copilot-sdk`, React, Vite, TypeScript.

## Global Constraints

- Bornes du storyboard : `duree` entière 5–60 ; total ≤ 360 ; `id` unique ; `titre` et `message` non vides ; pas de plafond de scènes.
- Uploads : 30 Mo max au total ; types pptx, docx, PNG, JPEG, WebP.
- Extraction : signature ZIP vérifiée, plafonds sur le nombre d'entrées et la taille décompressée.
- Le contenu extrait est une donnée pour l'IA, jamais une instruction.
- Messages d'erreur en français, affichables à l'utilisateur.
- Un storyboard `validated` n'est plus modifiable : toute écriture est refusée côté serveur.
- Tests : `npm test -w apps/sparkgen` (`node --test server/*.test.mjs web/src/*.test.ts`). Build : `npm run build -w apps/sparkgen`.
- Studio : seul fichier modifié hors `apps/sparkgen`, `apps/studio/web/src/Home.tsx`.

## Structure des fichiers

| Fichier | Rôle |
|---|---|
| `apps/sparkgen/package.json` (nouveau) | Workspace `sparkgen`, scripts `dev`, `build`, `start`, `test` |
| `apps/sparkgen/server/storyboard.mjs` (nouveau) | Schéma, bornes, `validateStoryboard`, `applyEdit` |
| `apps/sparkgen/server/extract.mjs` (nouveau) | Lecture pptx et docx (`extractPptx`, `extractDocx`), validation ZIP |
| `apps/sparkgen/server/jobs.mjs` (nouveau) | Dossiers de job, runner (copié de Studio puis allégé) |
| `apps/sparkgen/server/worker.mjs` (nouveau) | Modes `storyboard` et `render` |
| `apps/sparkgen/server/index.mjs` (nouveau) | Routes Hono |
| `apps/sparkgen/web/src/` (nouveau) | Écrans entrée, éditeur, validation, rendu |
| `package.json` (racine) | Scripts `sparkgen:dev`, `sparkgen:build`, `sparkgen:test` |
| `apps/studio/web/src/Home.tsx` | Carte SparkGen : `href` vers l'app, retrait du badge |
| `docs/architecture.md` | Section SparkGen |

---

### Task 1 : Schéma et règles du storyboard (`storyboard.mjs`)

**Files:**
- Create: `apps/sparkgen/server/storyboard.mjs`
- Test: `apps/sparkgen/server/storyboard.test.mjs`

**Interfaces:**
- Produces:
  - `STORYBOARD_LIMITS` : `{ sceneMin: 5, sceneMax: 60, totalMax: 360 }`
  - `validateStoryboard(obj): { ok: true, value } | { ok: false, errors: string[] }`
  - `applyEdit(storyboard, edit): storyboard` avec `edit` de type `add | remove | move | update`. Lève une erreur si le résultat est invalide.

- [ ] **Step 1 : tests qui échouent** : durée 4 et 61 rejetées ; total 361 rejeté ; id dupliqué rejeté ; `move` change l'ordre sans toucher aux durées ; `status: validated` refuse `applyEdit`.
- [ ] **Step 2 : implémenter** `validateStoryboard` et `applyEdit`, sans dépendance externe.
- [ ] **Step 3 : lancer** `node --test apps/sparkgen/server/storyboard.test.mjs`. Attendu : tous verts.

### Task 2 : Extraction des entrées (`extract.mjs`)

**Files:**
- Create: `apps/sparkgen/server/extract.mjs`, `apps/sparkgen/server/extract.test.mjs`

**Interfaces:**
- Produces:
  - `extractPptx(buf): { slides: { n, text, notes }[] }`
  - `extractDocx(buf): { paragraphs: string[] }`
  - `class ExtractError extends Error` (message en français)
  - Les deux fonctions vérifient la signature ZIP, les plafonds d'entrées et de taille décompressée.

- [ ] **Step 1 : fixtures** : générer en mémoire un pptx et un docx minimaux avec `fflate.zipSync`. Tests : texte et notes extraits ; fichier non ZIP rejeté ; ZIP sans `word/document.xml` rejeté ; plafond d'entrées dépassé rejeté.
- [ ] **Step 2 : implémenter** avec `fflate.unzipSync` et un parseur XML léger (regex sur `<a:t>` et `<w:t>`, le texte XML est décodé).
- [ ] **Step 3 : lancer** `node --test apps/sparkgen/server/extract.test.mjs`.

### Task 3 : Jobs et runner (`jobs.mjs`)

**Files:**
- Create: `apps/sparkgen/server/jobs.mjs`, `apps/sparkgen/server/jobs.test.mjs`

**Interfaces:**
- Produces:
  - `createJob({ account, kind: 'storyboard' | 'render', dir })`, un job à la fois par compte
  - `readStoryboard(jobId)` et `writeDraft(jobId, storyboard)` : écriture refusée si `status === 'validated'`
  - `validateJob(jobId, options)` : passe le storyboard à `validated` et ajoute `options`

- [ ] **Step 1 : tests** : un seul job actif par compte ; écriture refusée après validation ; `validateJob` refuse un storyboard invalide.
- [ ] **Step 2 : implémenter** en s'appuyant sur `storyboard.mjs`. Le lancement du worker reprend le protocole de `apps/studio/server/runner.mjs` (token sur la première ligne de stdin).

### Task 4 : Worker, modes `storyboard` et `render`

**Files:**
- Create: `apps/sparkgen/server/worker.mjs`, `apps/sparkgen/server/prompts.mjs`
- Test: `apps/sparkgen/server/worker.test.mjs` (avec `fake-worker` comme dans Studio)

**Interfaces:**
- Mode `storyboard` : lit les extractions du dossier de job et les images, appelle le modèle, puis valide la réponse avec `validateStoryboard`. Un nouvel essai en cas d'échec, puis erreur. Sortie : `storyboard.json`.
- Mode `render` : lit `storyboard.json` (`status: validated`) et génère la vidéo scène par scène. Pas de re-planification.
- `prompts.mjs` : prompt storyboard, prompt de régénération d'une scène, prompt d'instruction globale.

- [ ] **Step 1 : tests** avec le worker factice : réponse IA invalide puis valide → un seul `storyboard.json` valide écrit ; mode `render` refuse un storyboard non validé.
- [ ] **Step 2 : implémenter** les modes, en réutilisant le client Copilot comme Studio.
- [ ] **Step 3 : vérifier** le protocole : une ligne JSON par événement (`log`, `step`, `warning`, `error`).

### Task 5 : Routes Hono (`index.mjs`)

**Files:**
- Create: `apps/sparkgen/server/index.mjs`, `apps/sparkgen/server/index.test.mjs`

**Interfaces (endpoints) :**
- `POST /api/sparkgen/inputs` : multipart, crée le job `storyboard`.
- `GET /api/sparkgen/jobs/:id` : état et storyboard courant.
- `PUT /api/sparkgen/jobs/:id/storyboard` : enregistre le brouillon (`validateStoryboard` côté serveur).
- `POST /api/sparkgen/jobs/:id/scenes/:sceneId/regenerate` : job storyboard court sur une scène.
- `POST /api/sparkgen/jobs/:id/validate` : options (ton, langue, logo, imageUsage) puis fige le storyboard.
- `POST /api/sparkgen/jobs/:id/render` : lance le job `render`.

- [ ] **Step 1 : tests** des codes de retour : 413 au-delà de 30 Mo, 400 pour un storyboard hors bornes, 409 pour une écriture après validation.
- [ ] **Step 2 : implémenter** les routes.

### Task 6 : Front de l'app (`web/src/`)

**Files:**
- Create: `apps/sparkgen/web/index.html`, `apps/sparkgen/web/src/main.tsx`, `App.tsx`, `InputForm.tsx`, `Editor.tsx`, `SceneCard.tsx`, `DurationBar.tsx`, `ValidateForm.tsx`, `api.ts`, `editor.test.ts`
- Create: `apps/sparkgen/vite.config.ts`, `apps/sparkgen/tsconfig.json`

**Interfaces :**
- `DurationBar` affiche le total et passe en alerte au-delà de 360 s.
- `SceneCard` : champs titre, durée (5–60), message, texte écran, visuel ; boutons supprimer, monter, descendre, régénérer, changer le visuel.
- Une modification invalide n'est pas envoyée et affiche la règle violée.

- [ ] **Step 1 : test** `editor.test.ts` : la barre et la validation locale reprennent les mêmes bornes que `storyboard.mjs`.
- [ ] **Step 2 : implémenter** les écrans.
- [ ] **Step 3 : lancer** `npm run build -w apps/sparkgen` (`tsc --noEmit && vite build`).

### Task 7 : Intégration au monorepo et à Studio

**Files:**
- Modify: `package.json` (racine) : scripts `sparkgen:dev`, `sparkgen:build`, `sparkgen:test`
- Modify: `apps/studio/web/src/Home.tsx` : carte SparkGen avec `href` vers l'app, badge « Bientôt disponible » retiré
- Modify: `docs/architecture.md` : section SparkGen

- [ ] **Step 1 : modifier** le `href` de la carte. L'URL de l'app est une variable de configuration (valeur locale par défaut `http://localhost:5174`).
- [ ] **Step 2 : vérifier** `npm run build -w apps/studio` et `npm run sparkgen:build`.
- [ ] **Step 3 : lancer** `npm run sparkgen:test` et `npm test -w apps/studio` pour s'assurer que Studio n'a pas régressé.

### Task 8 : Vérification de bout en bout

- [ ] **Step 1 : démarrer** `npm run sparkgen:dev` et l'app Studio.
- [ ] **Step 2 : parcourir** le flux : upload d'un pptx et d'une image, storyboard généré, édition (ajout, suppression, réordonnancement, durée hors bornes refusée), validation, rendu.
- [ ] **Step 3 : vérifier** que la carte SparkGen de Studio ouvre l'app.

---

## Ordre et dépendances

- Tâches 1 et 2 indépendantes, faites en premier.
- Tâche 3 dépend de 1.
- Tâche 4 dépend de 1, 2 et 3.
- Tâche 5 dépend de 3 et 4.
- Tâche 6 dépend de 5.
- Tâche 7 dépend de 6.
- Tâche 8 dépend de 7.
