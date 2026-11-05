# Wake : plan et état d'avancement

## Problème
Nouvelle application TeamSpark « Wake » : l'utilisateur envoie une image, choisit un style, lance la génération, suit la progression par étapes, puis télécharge la « photo animée » et compare avant/après avec un curseur vertical.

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
- API : `GET /api/wake/styles`, `POST /api/wake/jobs` (multipart : `image`, `style` facultatif, `prompt`, `modele`), `GET /api/wake/jobs/:id`, `GET /api/wake/jobs/:id/video` (`?download=1` pour le téléchargement), `GET /api/wake/jobs/:id/source`.
- Parcours web : Upload → Style → Consigne → Générer → Progression → Résultat. L'identifiant du job est gardé dans `localStorage` pour reprendre après rechargement.
- Écran de progression calqué sur Spark Studio : barre « Avancement global », puis une carte repliable par étape (état, durée, nombre de lignes) qui contient le journal de l'étape. Le journal suit la fin pendant que l'étape tourne ; les cartes sont repliées sauf en cas d'erreur. Les traces viennent des appels d'outils du worker (`tracker.observe`) et des erreurs (`tracker.log`) ; le serveur renvoie `startedAt`, `endedAt` et `log` par étape dans la réponse de polling.
- Comparateur avant/après : image d'origine en fond, vidéo découpée à droite du curseur. Souris, tactile et clavier (flèches, Maj pour les grands pas, Début/Fin), rôle `slider`.
- Scripts racine : `wake:dev`, `wake:build`, `wake:test`.
- Dockerfile : sur le modèle de SparkGen. Le moteur est cloné depuis `lemo-wake` (scripts dans `skills/wake/scripts`, installés avec `npm ci`), Chromium via `playwright-core`, lien `CHROME=/usr/local/bin/wake-chrome`.
- Passerelle Sparks : `/wake` et `/wake/*` derrière la session (comme `/gen`), préfixe retiré avant transfert vers `WAKE_URL`. Relais Vite de dev vers le port 5175.
- Pipeline : `wake` ajouté aux filtres, au job `deploy-dev` (via `deploy-app.yml`, cas `wake`, smoke test attendu 401 sur `/wake/`) et au `docs/release.md`. `release.yml` volontairement inchangé tant qu'il n'existe pas d'app Wake en production.
- Provisioning : `infra/provision.sh dev` crée `teamspark-wake-dev` (ingress interne 3003, 1 à 2 réplicas, 4 Gi, secret `wake-github-token`) et renseigne `WAKE_URL` sur Sparks.
- Sélecteur de style : chaque carte affiche la miniature `web/public/styles/<slug>.webp` (66 fichiers, copiés depuis le dossier Lemo-Opuscar fourni par JM ; dépôt `lemomo-ai/lemo-opuscar` sous licence MIT). Un test vérifie qu'une miniature existe pour chaque style.
- Chargement du sélecteur : une grille de 12 cartes squelettes (animation shimmer, désactivée si `prefers-reduced-motion`) remplace le texte « Chargement des styles… » tant que le catalogue n'est pas reçu.
- Consigne utilisateur : une étape dédiée (`ConsigneStep.tsx`), après le choix du style et avant la génération. Elle est facultative (500 caractères maximum, compteur affiché) et permet de décrire la scène. `POST /api/wake/jobs` accepte un champ `prompt` (400 au-delà de 500 caractères). Le texte est transmis au worker par `WAKE_USER_PROMPT`, puis inséré dans le prompt agent sous la direction artistique du style, comme consigne de contenu. Il ne remplace pas les règles du prompt.
- Choix du modèle : l'étape consigne affiche trois cartes (Haiku 5.5, Sonnet 5.5, Opus 5.5), Sonnet 5.5 étant sélectionné par défaut. Le champ `model` de `POST /api/wake/jobs` est validé contre la liste de `server/models.mjs` (400 `Modèle inconnu.` sinon). Il est transmis au worker par `WAKE_MODEL` puis utilisé dans `createSession({ model })`. Les identifiants viennent de `client.listModels()` du SDK Copilot. La liste côté web est dans `web/src/models.ts`.
- Style facultatif : la carte « Sans style », en tête de la liste, permet de valider sans style. Le job part alors sans direction artistique (`style: null`). Le prompt demande de garder le rendu de l'image source, une boucle de 5 secondes et une animation fidèle. Sans consigne non plus, il demande une animation sobre. Le panneau « Vos choix » affiche « Sans style ». Cas d'usage : animer un logo, avec image seule.
- Panneau « Vos choix » : `web/src/ChoixPanel.tsx` remplace l'ancien récapitulatif. Il est à droite de l'étape (colonne de 300 px, sous 860 px il passe sous le contenu). Il liste quatre emplacements : Image, Style, Consigne, Modèle. Chaque choix apparaît comme une carte animée au clic sur « Valider ». Cliquer sur une carte revient à l'étape correspondante. Le bouton Générer est en bas du panneau et reste désactivé tant que l'image, le style et le modèle ne sont pas validés (la consigne peut être vide). Pendant la génération et le résultat, le panneau est en lecture seule. Après un rechargement, seul le style est connu (le job ne garde pas l'image ni la consigne côté client), donc seul le style est affiché.
- Intégration à la suite Sparks : `web/src/AppShell.tsx` reprend le gabarit de SparkGen. Il utilise `AppHeader` (marque Sparks, nom « Wake », fil d'Ariane à 5 étapes Image / Style / Consigne / Génération / Résultat), `AccountMenu` (profil, thème, déconnexion) et la version en pied de page. Le front charge `@sparks/ui/sparks.css` et les variables Sparks (`--canvas`, `--panel`, `--accent`, `--font-title`…). Les thèmes Magellan sombre, Océan et Forêt sont donc disponibles. `vite.config.ts` ajoute le plugin Tailwind (requis par `sparks.css`), la constante `__APP_VERSION__` et les relais de dev `/auth` et `/api/sparks`.
- Statistiques administrateur : entrée « Statistiques » dans le menu de profil (réservée aux administrateurs, comme SparkGen). Page `web/src/StatsView.tsx` : par modèle, coût estimé (total et fourchette), réussite, échecs, coût moyen par génération, durée moyenne, appels API, tokens, et durée moyenne de chaque étape. Le coût est calculé à partir des tokens réels remontés par le SDK (événement `assistant.usage` du worker), au tarif de `server/pricing.mjs`, avec une marge de ±30 %. Chaque job écrit `stats.json` dans son dossier ; `GET /api/wake/admin/stats` agrège ces fichiers (401 sans session, 403 si l'utilisateur n'est pas dans `STUDIO_ADMINS`). Les administrateurs sont lus dans `server/admin.mjs`, comme SparkGen.

## Résultats de vérification
- Spike moteur (run 9) : MP4 valide, produit sans modèles locaux.
- Génération de bout en bout via l'API (image `diable.jpg`, style Watercolor Brush) : job `done`, MP4 H.264 1180×662, 30 fps, 5 s, téléchargé en HTTP 200.
- Premier essai en échec « Jeton absent » : le worker fermait l'entrée avant d'avoir lu la ligne (`rl.close()` avant `resolve()`). Corrigé, puis validé par le second essai.
- Interface vérifiée avec Playwright sur Edge : écran résultat rendu, glisser du curseur à 20 % effectif, aucune erreur console.
- Docker : image `teamspark-wake` construite (après correction du chemin des scripts lemo-wake). Test de fumée du conteneur : page 200, `GET /api/wake/styles` 200, Chrome, ffmpeg, uv et python3 présents.
- Tests complets (`npm test --workspaces --if-present`) : tous verts.

## Risques et points ouverts
- **Blocage de session** : lors du spike, 3 runs sur 5 n'ont jamais atteint `session.idle`. Le watchdog couvre ce cas, mais la cause n'est pas identifiée.
- **Permissions shell** : la liste blanche PowerShell est fragile. Node, Python et uv sont autorisés, donc l'agent peut exécuter du code dans le dossier du job. Le worker retire les variables sensibles de son environnement.
- **Passe-plat Opuscar** : les styles sont des consignes de texte, pas les fichiers de style complets.
- **Qualité sans modèles locaux** : détourage limité, mouvement discret.
- **Licence CC BY-NC 4.0** : l'usage reste interne et non commercial.
- **Docker** : `LEMO_WAKE_REF` est figé sur le commit `f070df8bdf891d792012aabc054582b16e04f759` (récupération par SHA). Pour le mettre à jour, changer ce SHA dans `apps/wake/Dockerfile` et redéployer.
- **Jeton GitHub (`WAKE_GITHUB_TOKEN`)** : requis par le provisioning dev. Choix du jeton à trancher (compte de service recommandé plutôt qu'un jeton personnel).
- **Production** : pas d'app Wake en production. Une release échouerait pour `wake` tant qu'elle n'existe pas.
- **Vérification visuelle partielle** : le shell, le thème Magellan sombre et le thème Forêt ont été contrôlés. Les écrans Style et Résultat n'ont pas été recontrôlés, car ils exigent un job réel.
- **Audit npm** : 8 vulnérabilités signalées à l'installation (non traitées).
- **Statistiques** : noms des champs d'usage (`model`, `inputTokens`, `outputTokens`, `duration`) repris du worker Studio, à confirmer sur un vrai run Wake. Tarifs à vérifier face aux tarifs publics. Le dev doit avoir `SESSION_SECRET` et `STUDIO_ADMINS` (fournis par `configure_wake`).
- **Stockage** : jobs en mémoire, perdus au redémarrage du serveur. Un seul job actif à la fois (409 sinon).
