# Spark Wake : plan et état d'avancement

## Problème
Nouvelle application TeamSpark « Spark Wake » : l'utilisateur envoie une image, choisit un style, lance la génération, suit la progression par étapes, puis télécharge la « photo animée » et compare avant/après avec un curseur vertical.

## Constats
- **lemo-wake est un skill Claude Code** (`skills/wake/SKILL.md`), pas une API. Il découpe l'image, écrit la chorégraphie en code, rend les frames dans Chromium headless puis encode.
- **Styles** : les 66 styles de Lemo-Opuscar. Chaque style devient une consigne de direction artistique transmise à l'agent. Le skill Opuscar n'est pas appelé (lemo-wake l'interdit).
- **Licence** : lemo-wake est en CC BY-NC 4.0 (usage non commercial).

## Décisions
- **Moteur** : `@github/copilot-sdk`, comme SparkGen.
- **Formats** : MP4 seul.
- **Modèles locaux** : non utilisés pour le MVP. Le skill reçoit `models.py consent no`.
- **Watchdog** : le worker ne dépend pas de `session.idle`. Il finalise le job 2 minutes après l'apparition du fichier de sortie, avec un plafond global de 25 minutes.
- **Jeton GitHub** : variable `WAKE_GITHUB_TOKEN` (repli `GH_TOKEN`), transmise au worker sur stdin, jamais dans son environnement.
- **Skill** : `WAKE_SKILL_DIR` pointe sur le dossier `skills/wake` (contenant `SKILL.md` et `scripts/`). Le skill n'est pas vendu dans le dépôt.
- **Déploiement** : Docker, sur le modèle de `apps/sparkgen/Dockerfile`.

## Ce qui est implémenté
- Workspace `apps/wake` : API Hono (`server/`) et interface React/Vite (`web/`).
- API : `GET /api/wake/styles`, `POST /api/wake/jobs` (multipart : `image`, `style`), `GET /api/wake/jobs/:id`, `GET /api/wake/jobs/:id/video` (`?download=1` pour le téléchargement), `GET /api/wake/jobs/:id/source`.
- Parcours web : Upload → Style → Générer → Progression → Résultat. L'identifiant du job est gardé dans `localStorage` pour reprendre après rechargement.
- Comparateur avant/après : image d'origine en fond, vidéo découpée à droite du curseur. Souris, tactile et clavier (flèches, Maj pour les grands pas, Début/Fin), rôle `slider`.
- Scripts racine : `wake:dev`, `wake:build`, `wake:test`.
- Dockerfile : écrit sur le modèle de SparkGen, **non construit**.

## Résultats de vérification
- Spike moteur (run 9) : MP4 valide, produit sans modèles locaux.
- Génération de bout en bout via l'API (image `diable.jpg`, style Watercolor Brush) : job `done`, MP4 H.264 1180×662, 30 fps, 5 s, téléchargé en HTTP 200.
- Premier essai en échec « Jeton absent » : le worker fermait l'entrée avant d'avoir lu la ligne (`rl.close()` avant `resolve()`). Corrigé, puis validé par le second essai.
- Interface vérifiée avec Playwright sur Edge : écran résultat rendu, glisser du curseur à 20 % effectif, aucune erreur console.
- Tests : `npm run wake:test` (14 tests, dont un cas de non-régression pour un échec synchrone au lancement).

## Risques et points ouverts
- **Blocage de session** : lors du spike, 3 runs sur 5 n'ont jamais atteint `session.idle`. Le watchdog couvre ce cas, mais la cause n'est pas identifiée.
- **Permissions shell** : la liste blanche PowerShell est fragile. Node, Python et uv sont autorisés, donc l'agent peut exécuter du code dans le dossier du job. Le worker retire les variables sensibles de son environnement.
- **Passe-plat Opuscar** : les styles sont des consignes de texte, pas les fichiers de style complets.
- **Qualité sans modèles locaux** : détourage limité, mouvement discret.
- **Licence CC BY-NC 4.0** : l'usage reste interne et non commercial.
- **Docker** : non testé. `LEMO_WAKE_REF` vaut `main` et n'est pas figé sur un commit.
- **Audit npm** : 8 vulnérabilités signalées à l'installation (non traitées).
- **Stockage** : jobs en mémoire, perdus au redémarrage du serveur. Un seul job actif à la fois (409 sinon).
