# Durée de génération d'une séquence dans les statistiques

## Problème

Les statistiques admin (`/statistiques`) affichent des durées moyennes par étape,
mais pas le temps de génération d'une séquence en mode interactif. Le total de
chaque rendu interactif était archivé, sans détail par segment.

## Approche

- Mesurer la durée de chaque segment rendu (`renderInteractive`) et l'émettre
  comme événement `timing` (`segment-N`), comme le font déjà les appels LLM.
- Router ces timings dans `launchInteractive` vers les timings de la génération,
  puis les archiver avec le total existant.
- Calculer la moyenne, la médiane et le p90 par séquence dans `averagesOf`
  (`sequence`), et l'afficher comme une carte KPI sur `/statistiques`.

## Fichiers

- `apps/sparkgen/server/interactive.mjs` : émission du timing par segment.
- `apps/sparkgen/server/index.mjs` : routage et archivage des timings interactifs.
- `apps/sparkgen/server/usage.mjs` : helper `timeOf`, clé `sequence` dans `averagesOf`.
- `apps/sparkgen/web/src/api.ts` : type `TimeAverage`, champ `sequence`.
- `apps/sparkgen/web/src/screens/AdminStatsScreen.tsx` : carte « Temps moyen d'une séquence ».
- `apps/sparkgen/web/src/styles.css` : grille KPI passée à 5 colonnes.
- Tests : `interactive.test.mjs`, `usage.test.mjs`.

## Hypothèses

- « Statistiques » désigne l'écran admin `/statistiques`, pas le panneau par job.
- Seules les générations après ce changement portent le détail par segment.
  Les anciennes générations ne sont pas rétro-remplies.
- Les rendus interactifs n'ont pas de coût (`events: []`) : ils sont exclus des
  moyennes de coût, et seule la durée est comptée.

## Vérification

- `npm test` (166 tests) : OK.
- `npm run build` (`tsc --noEmit` et `vite build`) : OK.
- Disposition 5 colonnes des KPI non vérifiée visuellement (page admin protégée).

## Suivi

- [x] Émission et archivage du timing par segment
- [x] Agrégation `sequence` dans `averagesOf`
- [x] Carte KPI sur `/statistiques`
- [x] Tests unitaires
- [ ] Vérification visuelle de la grille à 5 colonnes
