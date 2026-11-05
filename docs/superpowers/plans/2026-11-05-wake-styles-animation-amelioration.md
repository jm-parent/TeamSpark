# Wake : styles d'animation et amélioration de la consigne

## Objectif

Permettre aux designers de Wake d'animer une image, un portrait, un logo ou une capture d'écran d'application :

- remplacer les 66 styles Lemo-Opuscar par un catalogue court, centré sur l'entrée et la sortie des éléments, l'extrapolation de la scène autour de la photo et les interfaces ;
- ajouter un bouton « Améliorer la description » dans la consigne, qui réécrit l'idée de l'utilisateur en mise en scène précise grâce à l'IA.

## Étapes

1. Catalogue : remplacer `apps/wake/server/styles.mjs` par 9 styles en français, rangés en 3 catégories (`Entrée & sortie`, `Extrapolation & mise en scène`, `Écran & interface`). Chaque style porte un `resume` et une icône textuelle.
2. Vignettes : supprimer les 66 miniatures `apps/wake/web/public/styles/*.webp`. Les nouveaux styles s'affichent avec une icône sur fond d'accent.
3. Amélioration : module `apps/wake/server/improve.mjs` (SDK Copilot, appel texte seul : `availableTools: []`, prompt système remplacé, permissions refusées, délai borné). Route `POST /api/wake/prompt/improve` avec `{ prompt, style, model }`, dépendance injectable pour les tests.
4. Interface : bouton « Améliorer la description » dans `ConsigneStep.tsx`, état de chargement et message d'erreur, appel via `improvePrompt` dans `api.ts`.
5. Tests : mise à jour de `wake.test.mjs` (9 styles, 3 catégories, sans miniatures) et tests de la route d'amélioration (400, 503, succès, 502).
6. Vérification : `npm run wake:test` et build du client web.

## Décisions

- Pas de génération d'image pour les vignettes : une carte avec une icône suffit, validé par le designer. Pas de vraies miniatures prévues pour l'instant.
- L'amélioration tourne dans le processus de l'API, sans worker, car c'est un appel court sans fichiers.
- Format de consigne : l'amélioration et le prompt sans consigne (avec style) produisent un scénario en `### Mouvement` suivi de 3 à 5 étapes numérotées, dans l'ordre du temps. Le texte reste sous 1 500 caractères, la limite de la consigne.
- Une capture d'écran (application ou site) se traite comme une image : le style « Interface qui se remplit » décrit l'apparition des éléments dans l'ordre de lecture. Un second fichier (ex. cadre de téléphone vide) n'est pas accepté : une seule image par génération, choix validé par le designer.
