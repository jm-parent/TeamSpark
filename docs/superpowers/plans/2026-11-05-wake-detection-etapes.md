# Wake : détection des étapes de progression plus stable

## Problème
Les étapes de l'écran de progression sont déduites par mots-clés des appels d'outils (`apps/wake/server/progress.mjs`). Une lecture de script (`view …/encode.py`) ou un contenu écrit (`apply_patch` contenant « loop », « frame »…) pouvait faire sauter l'étape courante vers l'avant. L'avancement ne recule jamais : les étapes sautées restaient « Terminé » sans journal.

## Décisions
- Les appels `view`, `read`, `grep`, `glob`, `list` ne lancent aucune étape ; ils restent dans le journal.
- Les règles ne lisent que le nom de l'outil et ses chemins ou commandes. Le contenu écrit (`content`, `file_text`, `old_str`, `new_str`, `input`, `patch`) est retiré. Pour `apply_patch`, seules les lignes `*** Add/Update/Delete File:` sont gardées.
- Le worker transmet les arguments sous forme d'objet ; le tracker reçoit `observe(name, args)`.

## Étapes
1. Modifier `worker.mjs` (événement `tool` avec `args` objet) et `app.mjs` (appel `observe(name, args)`).
2. Modifier `progress.mjs` (filtrage du signal, lectures passives).
3. Adapter `wake.test.mjs` et ajouter le cas « lecture de script et contenu écrit ».
4. Lancer `npm run wake:test`.

## Limites connues
Le découpage reste une heuristique. Une commande shell qui mentionne « encode » ou « mp4 » peut encore avancer l'étape trop tôt. La correction durable est un marqueur d'étape émis par les scripts du skill `/opt/lemo-wake`, hors de ce dépôt.
