# Wake : quotas du compte Copilot dans les statistiques

## Besoin

Dans les statistiques admin, voir le compte Copilot qui porte les générations : quota restant, utilisé, dépassement et date de réinitialisation.

## Approche

- Le SDK expose `account.getQuota({ gitHubToken })`, qui renvoie les snapshots par type (chat, complétions, requêtes premium). Le jeton est celui de Wake (`WAKE_GITHUB_TOKEN`).
- [quota.mjs](C:/Devs/TeamSpark/apps/wake/server/quota.mjs) : `readAccountQuota(token)` démarre un client SDK temporaire, lit les quotas puis arrête le client.
- [app.mjs](C:/Devs/TeamSpark/apps/wake/server/app.mjs) : `/api/wake/admin/stats` ajoute `account` (`quotas` ou `error`). Une erreur de quota ne bloque pas les statistiques.
- Vues React et classic : section « Compte Copilot » avec un tableau des quotas.

## Décisions

- Le nom du compte n'est pas affiché : `getQuota` ne renvoie pas d'identité. Le plan Copilot (SKU) n'est pas non plus lu, il faudrait un autre RPC.
- Pas de cache : la lecture lance une fois le CLI du SDK par ouverture de la page admin.

## Tests

- [wake.test.mjs](C:/Devs/TeamSpark/apps/wake/server/wake.test.mjs) : mapping des snapshots et jeton transmis avec faux client ; statistiques avec quotas, et avec erreur de quota.
- `npm test` et `npm run build` dans `apps/wake`.
- Appel réel vérifié en local avec un jeton `gh` (lecture seule).
