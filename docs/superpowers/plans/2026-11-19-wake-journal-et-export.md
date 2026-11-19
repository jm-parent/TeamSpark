# Wake : journal horodaté, export des logs et arborescence des étapes

## Problème

Un job Wake vidéo (41 min) ne laisse pas assez de trace pour dire quel appel `bash` a expiré, ni combien de temps dure chaque étape. Les événements du worker n'ont pas d'heure, le suivi d'étapes peut sauter une étape sans la signaler, et les logs ne peuvent pas être exportés.

## Changements

- **Worker** (`apps/wake/server/worker.mjs`) : chaque événement est horodaté (`ts`) et recopié dans `events.jsonl` du job. Les appels d'outils ont leur fin (`tool_done`, succès, durée). Une question de l'agent reçoit une réponse immédiate (`unattendedInput`, `permissions.mjs`), sans bloquer le job.
- **Prompt vidéo** (`prompt.mjs`) : les commandes longues se lancent avec `initial_wait` ≤ 120 s, puis `read_bash` jusqu'à la fin ; pas de rendu relancé tant que le précédent tourne.
- **Progression** (`progress.mjs`) : une étape traversée sans action est marquée `skipped` (état affiché inchangé).
- **Arborescence et export** (`logs.mjs`) : `Job → étape → appel`, avec durées, succès et erreurs. Export Markdown (`?format=md`) et JSON complet (`?format=json`, avec le journal).
- **Route** (`app.mjs`) : `GET /api/wake/jobs/:id/logs`, même contrôle de propriétaire que les autres routes du job.
- **Interface** (`ProgressStep.tsx`, `api.ts`) : deux liens d'export pendant et après la génération.

## Hors périmètre de ce changement

- Lien `bash` ↔ `read_bash` : le `shellId` d'un `bash` est dans son résultat, dont le format n'a pas été vérifié.
- Arrêt explicite des shells enfants à la fin du worker : à vérifier avant de modifier `finish()`.
- Alignement des délais (25 min worker, 60 min vidéo) : changement de comportement, à trancher.
- Rendu atomique de `render.mjs` (motionmaxxing, hors dépôt).

## Suite : échéance pour l'agent (job vidéo en « Délai dépassé »)

Un job a atteint la limite de 60 min du worker pendant « Rendu des images » (59 min 31 s), sans MP4 final. Corrections :

- **Un seul brouillon** : pas de second brouillon de contrôle ; les corrections vont directement dans le rendu final.
- **Échéance réelle** : le worker calcule `deadline` = début + 60 min − 10 min (réserve pour remux, contrôle et QA) et la donne au prompt. L'agent vérifie l'heure avec `node -e` avant chaque rendu.
- **Repli** : si l'heure actuelle plus 4 fois la durée du brouillon dépasse l'échéance, le rendu final part en `--scale 0.5` et l'agent le signale. Le facteur 4 est une estimation (rapport des pixels), non mesurée.

Limite de 60 min inchangée.

## Vérification

- `node --test server/*.test.mjs` : 59 tests passent.

