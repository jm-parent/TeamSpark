# Corrections de l'intégration lemo-wake (apps/wake)

Référence : skill amont lemo-wake, SHA `f070df8` (v1.1.0). Une tâche = un commit. Le code amont (`/opt/lemo-wake`) n'est pas modifié.

## T1 : Chromium en conteneur (fait)
- `apps/wake/Dockerfile` : `wake-chrome` est un wrapper généré (`--no-sandbox --disable-gpu --disable-dev-shm-usage`) au lieu d'un symlink.
- Le wrapper pointe sur le headless shell de Playwright. Le Chromium complet plante au démarrage dans le conteneur (trap 133), et `CHROME` court-circuite le tri de `findChromium` amont.
- Vérifié : `wake-chrome --headless=new --dump-dom about:blank` renvoie `<html>`, code 0. `doctor.mjs` : `browser` et `browser start` en ok. Lancement Playwright minimal avec les arguments de `render.mjs` : ok (sans rendu).

## T2 : Surface du shell et du skill upload (fait ; isolation multi-locataire décidée : usage interne)
- Décision de JM : usage interne de confiance. Pas d'isolation par job ni de dossier par utilisateur pour l'instant. Le worker peut donc lire les jobs voisins dans `WAKE_JOBS_DIR` ; c'est un risque accepté, à revoir si l'outil s'ouvre à des utilisateurs non fiables. Documenté ici, non implémenté.
## T2 (détail) : Surface du shell et du skill upload
- `apps/wake/server/skills.mjs` (nouveau) : `createSkillsDir` crée un dossier temporaire qui ne contient qu'un lien `wake` vers le skill ; `removeSkillsDir` le supprime. Le lien est hors du dossier du job, pour qu'il ne passe pas la garde d'écriture.
- `apps/wake/server/worker.mjs` : `skillDirectories` pointe sur ce dossier, nettoyé à la fin et en cas d'erreur.
- `apps/wake/Dockerfile` : `git sparse-checkout set skills/wake` avant le clone, donc `upload` et `layers` ne sont pas dans l'image. L'amont n'est pas modifié.
- `apps/wake/server/permissions.mjs` : commentaire indiquant que le filtre par nom n'est pas une frontière de sécurité.
- Vérifié : `npm run wake:test` (41/41, dont le test du dossier de skills) ; image reconstruite, `ls /opt/lemo-wake/skills` = `wake` ; `command -v gh` = absent (code 127).
- Non vérifié : que le SDK ne charge que `wake` dans une vraie session (demande un jeton).
- Décision à prendre : (retirée) usage interne retenu par JM, voir l'en-tête de cette section.
## T3 : Modèles ONNX et consentement (fait)

- Choix validé par JM : modèles préchargés au build (~600 Mo ajoutés à l'image).
- `LEMO_WAKE_MODELS=/data/wake-models`, dossier créé et possédé par `sparks`.
- `models.py fetch all --yes` au build : téléchargement vérifié par sha256, consentement enregistré au build. Un volume monté sur `/data` masquerait les modèles.
- Prompt : l'agent vérifie le statut, ne télécharge rien, ne change jamais le consentement, et signale explicitement un modèle manquant.
- Vérifié : 6/6 modèles installés ; `models.py consent no` écrit sans `PermissionError` (conteneur jetable) ; `doctor.mjs` affiche `/data/wake-models` ; `npm run wake:test` 42/42.
- Non vérifié : un agent réel qui lit le statut pendant un job ; `LEMO_WAKE_MODELS` atteignant le shell du SDK.
## T4 : Chaîne du prompt (fait sur le prompt ; test de job réel en attente)

- `prompt.mjs` impose : lecture de `taste.md` et de la section « By image type » de `motion-grammar.md` avant de planifier ; `new_project.py` puis `<slug>-alive/DIRECTOR.md` avant le code d'animation ; boucle fermée obligatoire (dans l'image ou `reset.py`) ; `encode.py` puis `qa.py` avec correction des FAIL ; arrêt explicite si les images ne sont pas visibles.
- Vérifié : `npm run wake:test` 43/43, dont un test qui contrôle chacune des consignes.
- Vérifié : `qa.py --help` s'exécute dans l'image et télécharge ses dépendances depuis PyPI (accessible depuis ce poste). - Préinstallation faite (JM validé) : le Dockerfile lance `--help` sur les 10 scripts PEP 723 au build, ce qui remplit le cache `uv` de `sparks` (`/home/sparks/.cache/uv`, 353 Mo). Vérifié : `docker run --network none` → les 10 scripts rc 0 ; `uv --offline run --script qa.py --help` rc 0. Image 5,84 Go.
- Job réel (`a4841424-…`, image avant `a7de5e2`, `claude-sonnet-5.5`, 5 s, terminé en ~5,5 min) : `DIRECTOR.md`, `test-signal-alive/`, `history.jsonl` et `out/` présents. Partiel : `qa.py` n'a jamais été lancé (0 occurrence dans `meta.json`, `render.log` et tout le dossier du job). La consigne 4 n'a pas été suivie. L'agent a ajouté `--no-gif` à l'encodage.
- Constaté : l'agent a ouvert ses PNG avec `view` (`t_1.25.png`, `source.png`, planches `review-sheet.jpg`), donc le modèle voit les images.
- Non vérifié : que le modèle voit réellement les images (`view`) dans la session Copilot.
## T5 : WebP, entrée 2560 px, historique (fait)
- `apps/wake/server/webp.mjs` : plafond de 8 Mo (`MAX_WEBP_BYTES`). Tentatives : qualité 70, puis 15 fps, puis 12 fps et qualité 50. Si la dernière dépasse encore, erreur « WebP trop lourd… » ; le fichier `.part` est supprimé, rien n'est écrit.
- `apps/wake/server/source.mjs` (nouveau) : `fitSource` lit les dimensions avec ffprobe, refuse un fichier qui n'est pas une image, et ramène le côté long à 2560 px en gardant le rapport (fichier temporaire puis renommage).
- `apps/wake/server/app.mjs` : l'image est écrite dans un fichier temporaire, contrôlée et réduite avant `createJob`. Une image refusée répond 400 et ne crée aucun job. Le fichier est ensuite copié dans le dossier du job, et le temporaire est supprimé dans tous les cas.
- Historique : `history.jsonl` est écrit dans le dossier de chaque job (`prompt.mjs`), donc il persiste avec le dossier du job sous `WAKE_JOBS_DIR` (`/data/wake-jobs` dans l'image). Il n'est pas partagé entre jobs. Choix volontaire : pas de persistance inter-jobs.
- Vérifié : `npm run wake:test` (depuis la racine) 50/50. Une image 6000×3000 donne 2560×1280 (test unitaire et test endpoint) ; une petite image est inchangée ; un texte est refusé en 400 sans job ; un WebP au-dessus du plafond est refusé sans fichier restant ; un WebP sous le plafond est écrit sans `.part`.
- Non vérifié : la taille d'un WebP issu d'un vrai job (les tests utilisent une vidéo de 1 s).
- Correctif (demande de JM) : si ffprobe ou ffmpeg est absent (ENOENT), `source.mjs` relance l'erreur telle quelle et `app.mjs` répond 500 « Traitement d’image indisponible… ». Une image invalide reste une 400. Test unitaire ajouté dans `source.test.mjs`. `npm run wake:test` : 51/51.
## T6 : Vérifications d'exécution (fait)
- Image `teamspark-wake` reconstruite depuis HEAD (`docker build -t teamspark-wake -f apps/wake/Dockerfile .`, succès).
- `docker run --rm --entrypoint sh teamspark-wake -c 'command -v gh; echo gh=$?'` : sortie `gh=127`, `gh` absent.
- `node /opt/lemo-wake/skills/wake/scripts/doctor.mjs` (dans l'image) : Node 24.21.0, playwright-core 1.63.0, browser `/usr/local/bin/wake-chrome` ok, browser start ok, ffmpeg/ffprobe 5.1.9 ok, uv 0.13.7 ok, « 6/6 files present; download consent: yes; folder: /data/wake-models ». Code de sortie 0.
- `uv run --script /opt/lemo-wake/skills/wake/scripts/qa.py --help` : code 0, aide affichée. Dépendances numpy et opencv-python-headless téléchargées depuis PyPI à l'exécution.
- Job réel (image avant `a7de5e2`) : `jobs/a4841424-…/` contient `DIRECTOR.md`, `test-signal-alive/`, `history.jsonl` (1 ligne, `verdict` et `why` vides), `out/animated.mp4` (205 Ko), `out/animated.webp` (2,2 Mo, sous le plafond de 8 Mo). `qa.py` absent.
- Constaté, MP4 à 30 fps : `encode.py` garde le fps du dossier de frames (`--fps` 30 par défaut, `encode.py:114`) pour le MP4 (`enc_mp4`, `encode.py:80-81`). Le fps réduit (12) ne s'applique qu'aux tiers WebP/GIF/sticker (`pick_frames`, `encode.py:75-77`). Le prompt ne fixe aucun fps. Ce n'est pas un bug de l'intégration, mais la consigne ne l'explique pas.
- Décisions de JM : rendu réel autorisé. Usage non commercial (CC BY-NC-4.0). Le job réel a utilisé un jeton GitHub dans le conteneur (`WAKE_GITHUB_TOKEN`), autorisé par JM. Conteneur supprimé et données de test effacées après le job.

## QA automatique après job (fait ; décision de JM : le worker lance qa.py)
- `server/qa.mjs` : `runQa` trouve le premier `<slug>-alive/`, lance `uv run --script qa.py <src>/frames --src <src> --encode <slug>-alive/<slug>.encode.json --source <source>` et écrit `out/qa.txt` (sortie) et `out/qa.json`. Sans projet, écrit « non lancé ».
- `server/worker.mjs` : appelé dans `finish` uniquement si le job réussit, avant `done`. Une erreur de qa est journalisée sur stderr et ne bloque pas la livraison.
- `server/app.mjs` : `out/qa.txt` est ajouté au ZIP sous `controle-qualite.txt` s'il existe.
- Choix : un FAIL est rapporté, il ne fait pas échouer le job (hypothèse à confirmer).
- Vérifié : `npm run wake:test` 53/53 (dont 2 tests `qa.test.mjs`). `qa.py` réel dans l'image (`docker run --network none`, 5 frames générées par ffmpeg, sans rendu lemo-wake) : rc 0, JSON `level/item/msg` conforme à `qa.mjs`.
- Non vérifié : passage dans un job réel (rendu coûteux, non lancé sans accord) ; l'image contenant ce code n'est pas reconstruite.
