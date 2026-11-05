# Corrections de l'intégration lemo-wake (apps/wake)

Référence : skill amont lemo-wake, SHA `f070df8` (v1.1.0). Une tâche = un commit. Le code amont (`/opt/lemo-wake`) n'est pas modifié.

## T1 : Chromium en conteneur (fait)
- `apps/wake/Dockerfile` : `wake-chrome` est un wrapper généré (`--no-sandbox --disable-gpu --disable-dev-shm-usage`) au lieu d'un symlink.
- Le wrapper pointe sur le headless shell de Playwright. Le Chromium complet plante au démarrage dans le conteneur (trap 133), et `CHROME` court-circuite le tri de `findChromium` amont.
- Vérifié : `wake-chrome --headless=new --dump-dom about:blank` renvoie `<html>`, code 0. `doctor.mjs` : `browser` et `browser start` en ok. Lancement Playwright minimal avec les arguments de `render.mjs` : ok (sans rendu).

## T2 : Surface du shell et du skill upload (fait, sauf décision multi-locataire)
- `apps/wake/server/skills.mjs` (nouveau) : `createSkillsDir` crée un dossier temporaire qui ne contient qu'un lien `wake` vers le skill ; `removeSkillsDir` le supprime. Le lien est hors du dossier du job, pour qu'il ne passe pas la garde d'écriture.
- `apps/wake/server/worker.mjs` : `skillDirectories` pointe sur ce dossier, nettoyé à la fin et en cas d'erreur.
- `apps/wake/Dockerfile` : `git sparse-checkout set skills/wake` avant le clone, donc `upload` et `layers` ne sont pas dans l'image. L'amont n'est pas modifié.
- `apps/wake/server/permissions.mjs` : commentaire indiquant que le filtre par nom n'est pas une frontière de sécurité.
- Vérifié : `npm run wake:test` (41/41, dont le test du dossier de skills) ; image reconstruite, `ls /opt/lemo-wake/skills` = `wake` ; `command -v gh` = absent (code 127).
- Non vérifié : que le SDK ne charge que `wake` dans une vraie session (demande un jeton).
- Décision à prendre : l'application est multi-locataire (`ownerOf`/`ownJob` dans `app.mjs`). Le filtre shell ne suffit pas. Options : un conteneur par job, ou un dossier de jobs par utilisateur sans accès aux voisins. Non implémenté.
## T3 : Modèles ONNX et consentement (fait)

- Choix validé par JM : modèles préchargés au build (~600 Mo ajoutés à l'image).
- `LEMO_WAKE_MODELS=/data/wake-models`, dossier créé et possédé par `sparks`.
- `models.py fetch all --yes` au build : téléchargement vérifié par sha256, consentement enregistré au build. Un volume monté sur `/data` masquerait les modèles.
- Prompt : l'agent vérifie le statut, ne télécharge rien, ne change jamais le consentement, et signale explicitement un modèle manquant.
- Vérifié : 6/6 modèles installés ; `models.py consent no` écrit sans `PermissionError` (conteneur jetable) ; `doctor.mjs` affiche `/data/wake-models` ; `npm run wake:test` 42/42.
- Non vérifié : un agent réel qui lit le statut pendant un job ; `LEMO_WAKE_MODELS` atteignant le shell du SDK.
## T4 : Chaîne du prompt (à faire)
## T5 : WebP, entrée 2560 px, historique (à faire)
## T6 : Vérifications d'exécution (à faire)
