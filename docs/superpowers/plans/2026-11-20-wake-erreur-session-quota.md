# Wake : « Session terminée avant la fin du rendu vidéo » sans cause affichée

## Problème

Une vidéo lancée sur Wake échoue à l'étape « Analyse de la vidéo » après 9 à 11 s, avec la seule ligne « Session terminée avant la fin du rendu vidéo. ». Aucun appel d'outil n'a eu lieu.

## Cause

Job `4eafc2a4-04c7-4494-b522-c55f9efb45a6` (teamspark-wake-dev, modèle claude-sonnet-5.5), vérifié dans le dossier `.copilot` du job :

- le SDK a émis `session.error` : `errorType: quota`, `errorCode: quota_exceeded`, HTTP 402, « You have exceeded your monthly quota » ;
- la session s'est ensuite terminée (`session.idle`), sans sortie vidéo ;
- [worker.mjs](C:/Devs/TeamSpark/apps/wake/server/worker.mjs) ignorait `session.error` et répondait par le message générique.

La quota mensuelle Copilot du compte dont le jeton est stocké dans `WAKE_GITHUB_TOKEN` est épuisée. Le correctif de code ne la lève pas : il rend l'erreur visible.

## Correctif

- [runner.mjs](C:/Devs/TeamSpark/apps/wake/server/runner.mjs) : `describeSessionError(error, fallback)` renvoie « Génération interrompue par le service Copilot : … » quand le SDK a fourni un message, sinon le message générique, tronqué à 300 caractères.
- [worker.mjs](C:/Devs/TeamSpark/apps/wake/server/worker.mjs) : écoute `session.error`, garde son message, l'écrit dans le journal du job (`session_error`) et l'utilise à la fin de session (`settle`). Valable pour les jobs image et vidéo.

Les événements inconnus sont ignorés par `app.mjs`, le nouvel événement ne change donc pas le reste de la chaîne.

## Tests

- [wake.test.mjs](C:/Devs/TeamSpark/apps/wake/server/wake.test.mjs) : un message SDK remplace le générique ; sans message (ou message vide), le générique est gardé.
- `npm test` dans `apps/wake` : 65 tests réussis.

Le câblage du worker (événement `session.error` suivi de `session.idle`) n'est pas couvert par un test : il faudrait un faux SDK. Il est vérifié à la lecture et par `node --check`.

## À faire hors code

- Vérifier la quota Copilot du compte porteur de `WAKE_GITHUB_TOKEN` (dev et prod), ou changer de jeton.
