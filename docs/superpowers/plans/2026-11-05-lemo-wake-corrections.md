# Corrections de l'intégration lemo-wake (apps/wake)

Référence : skill amont lemo-wake, SHA `f070df8` (v1.1.0). Une tâche = un commit. Le code amont (`/opt/lemo-wake`) n'est pas modifié.

## T1 : Chromium en conteneur (fait)
- `apps/wake/Dockerfile` : `wake-chrome` est un wrapper généré (`--no-sandbox --disable-gpu --disable-dev-shm-usage`) au lieu d'un symlink.
- Le wrapper pointe sur le headless shell de Playwright. Le Chromium complet plante au démarrage dans le conteneur (trap 133), et `CHROME` court-circuite le tri de `findChromium` amont.
- Vérifié : `wake-chrome --headless=new --dump-dom about:blank` renvoie `<html>`, code 0. `doctor.mjs` : `browser` et `browser start` en ok. Lancement Playwright minimal avec les arguments de `render.mjs` : ok (sans rendu).

## T2 : Surface du shell et du skill upload (à faire)
## T3 : Modèles ONNX et consentement (à faire, choix à valider avec JM)
## T4 : Chaîne du prompt (à faire)
## T5 : WebP, entrée 2560 px, historique (à faire)
## T6 : Vérifications d'exécution (à faire)
