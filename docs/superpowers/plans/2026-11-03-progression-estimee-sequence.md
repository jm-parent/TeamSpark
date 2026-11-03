# Progression estimée d'une séquence

## Problème

Pendant le rendu interactif, la barre de progression ne bouge qu'à la fin de chaque
séquence : elle saute d'un coup. Les statistiques mesurent désormais la durée moyenne
d'une séquence (`averagesOf().sequence`). On s'en sert pour faire avancer la barre
entre deux étapes réelles, pour que l'utilisateur voie la génération progresser.

## Approche

- Serveur : chaque début de segment écrit `segmentStartedAt` dans l'état interactif,
  pour que l'estimation survive à un rechargement de page.
- Serveur : nouvelle route `GET /estimates/sequence` (authentifiée) qui renvoie la
  durée moyenne d'une séquence, toutes générations confondues. Un seul nombre agrégé,
  sans donnée personnelle, lisible par tous les comptes.
- Client : helper pur `creepPercent(from, to, elapsedMs, averageMs)` =
  `from + (to - from) * min(1 - e^(-t / moyenne), 0.95)`. La barre avance sans jamais
  atteindre l'étape suivante, qui ne se valide qu'à la réponse réelle du serveur.
- Client : `GenerationProgress` tourne toutes les 500 ms, et la barre garde une
  valeur décimale (pas de saut de 1 %). Le pourcentage affiché est tronqué.
- Sans moyenne (aucune séquence mesurée) ou pendant l'assemblage : comportement actuel.

## Hypothèses

- La moyenne est la moyenne arithmétique (`sequence.ms`), comme demandé.
- L'estimation utilise toutes les générations, pas seulement celles du compte.
- Seules les générations après le changement de mesure alimentent la moyenne.

## Fichiers

- `apps/sparkgen/server/interactive.mjs` : `segmentStartedAt` dans `onProgress`.
- `apps/sparkgen/server/index.mjs` : route `GET /estimates/sequence`.
- `apps/sparkgen/web/src/progressEstimate.ts` (+ `.test.ts`) : `creepPercent`.
- `apps/sparkgen/web/src/api.ts` : `segmentStartedAt`, `getSequenceEstimate`.
- `apps/sparkgen/web/src/screens/VideoScreen.tsx` : estimation dans `GenerationProgress`.
- `apps/sparkgen/web/src/styles.css` : transition de la barre.
- Tests : `interactive.test.mjs`, `index.test.mjs`.
- `apps/sparkgen/PRODUCT.md` : une phrase sur l'avancement estimé.

## Vérification

- `npm test`, `npm run build`, e2e `generation.spec.ts`.
- Vérification visuelle de la barre pendant un rendu si l'environnement le permet.

## Suivi

- [x] Serveur : `segmentStartedAt` et route d'estimation
- [x] Helper `creepPercent` et tests
- [x] Client : animation dans `GenerationProgress`
- [x] Tests, build, e2e
