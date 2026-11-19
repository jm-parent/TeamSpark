# Wake : job vidéo qui échoue sur « moov atom not found »

## Problème

Le job vidéo `6c548cf6-b03a-4146-b876-d15c21a84110` échoue à l'étape 3 « Rendu des images » après 59 min 38 s.
Message : `moov atom not found ... Error opening input file .../out/picture.mp4`.

Le journal montre que l'agent attendait son rendu final par plusieurs `read_bash` (`delay 300`, puis `delay 180`), sans événement d'outil pendant la wait. Le job passe ensuite à « Assemblage du son d'origine » et le remux échoue sur un `picture.mp4` tronqué.

## Cause

- [worker.mjs](C:/Devs/TeamSpark/apps/wake/server/worker.mjs) considère la sortie prête dès que `picture.mp4` est non vide et stable depuis 3 s. Aucun contrôle que c'est un MP4 entier (atome `moov` écrit en fin de fichier).
- Pendant une wait longue, aucun événement n'arrive : après `IDLE_AFTER_OUTPUT_MS` (2 min), la minuterie arrête la session sur un fichier encore en cours d'écriture.
- `session.idle` a le même défaut : un fichier partiel est accepté si l'agent termine son tour.
- Le fichier tronqué passe ensuite au remux (`-c copy`), qui échoue, et l'utilisateur ne reçoit qu'une erreur ffmpeg brute.

Cause confirmée par le code et le journal. Le fichier serveur `/data/wake-jobs/.../picture.mp4` n'a pas pu être inspecté depuis la session.

## Correctif (jobs vidéo uniquement)

- [video.mjs](C:/Devs/TeamSpark/apps/wake/server/video.mjs) : `outputIsComplete(path)`, vrai si `probeVideo` lit une piste vidéo avec une durée > 0.
- [worker.mjs](C:/Devs/TeamSpark/apps/wake/server/worker.mjs) : `readyOutput()` ajoute ce contrôle en mode `video` seulement. Il sert à `session.idle` et à la minuterie. Un rendu interrompu fait échouer le job avec « Session terminée avant la fin du rendu vidéo. » au lieu d'une erreur de remux.
- Les jobs image gardent exactement l'ancienne condition (`outputReady()`).

Écart par rapport au plan validé : l'arrêt par inactivité est conservé en mode vidéo, mais seulement quand la sortie est un MP4 entier. Le supprimer aurait fait attendre jusqu'à 60 minutes les jobs dont `session.idle` n'arrive pas.

## Tests

- [wake.test.mjs](C:/Devs/TeamSpark/apps/wake/server/wake.test.mjs) : un MP4 entier est accepté, un MP4 tronqué avant `moov` et un faux fichier sont refusés (ffmpeg réel).
- `npm test` dans `apps/wake` : 60 tests réussis.

## À faire côté serveur

- Pour le job `6c548cf6-...` : `ls -l .../out/` et `ffprobe picture.mp4` (un fichier sans `moov` confirme la cause), et `worker-error.log`.
- Après déploiement : relancer une vidéo courte et vérifier qu'elle passe à « Terminé » avec le son d'origine.
