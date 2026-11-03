# SparkGen : squelettes de la timeline pendant la rédaction

## Problème

Après le choix du design, l'utilisateur voyait l'écran intermédiaire « Rédaction du storyboard », puis « Application du design… », avant d'arriver sur la timeline. Il veut aller directement sur l'écran storyboard et y voir des squelettes des scènes.

## Approche

- Le choix du design ouvre tout de suite la timeline (`/jobs/:jobId/timeline`).
- Tant que le storyboard n'existe pas, la timeline affiche des squelettes : 3 scènes et le nœud Fin, en lecture seule. Les positions viennent de `defaultPosition`.
- La barre de progression (étapes, compteur, journal, erreur, annulation) occupe le bandeau d'état de la timeline.
- Le design s'applique en arrière-plan une fois le storyboard arrivé : « Application du design… » s'affiche dans le bandeau, l'édition et le lancement des maquettes sont désactivés le temps de l'application.
- L'écran « Application du design… » et `StoryboardWaiting` sont supprimés.

## Décisions

- Les squelettes sont un composant séparé (`StoryboardSkeletonTimeline`), et non un storyboard optionnel passé à `StoryboardTimelineScreen`. Le composant de timeline reste inchangé.
- Le nombre de squelettes est fixé à 3 scènes plus la Fin.
- Une fois le choix fait, `pendingDesign` masque l'écran de design. L'effet de redirection d'URL ne renvoie plus vers `/design` tant que le choix est en attente.

## Fichiers

- `apps/sparkgen/web/src/screens/StoryboardSkeletonTimeline.tsx` (nouveau) : squelettes et barre de progression.
- `apps/sparkgen/web/src/screens/StoryboardScreen.tsx` : navigation au choix, squelettes sans storyboard, design en arrière-plan.
- `apps/sparkgen/web/src/screens/StoryboardWaiting.tsx` : supprimé.
- `apps/sparkgen/web/src/styles.css` : styles `.sb-progress*` et `.tl-skeleton*` ; ancien bloc d'attente retiré.

## Transition squelettes → storyboard

- Quand le storyboard arrive alors que les squelettes étaient affichés, la vue réelle reçoit `sb-view-handoff` : elle apparaît en fondu (320 ms, délai de 120 ms).
- Les nœuds réels suivent le même délai (`.sb-view-handoff .tl-node`).
- Les squelettes restent en superposition (`.sb-skeleton-ghost`) et disparaissent en fondu sur 200 ms.
- La classe est retirée après `HANDOFF_MS` (520 ms), une fois les animations terminées.
- Seule l'opacité est animée. `prefers-reduced-motion` désactive l'animation et masque le fantôme.
- L'effet dépend de booléens (`skeletonShown`, `hasStoryboard`), et non de l'objet `storyboard` : `useJob` le remplace à chaque poll.

## Vérification

- `npm run build` (tsc + vite) : OK.
- `npm test` : OK.
- Navigateur (mock avec délai de 12 s) : le parcours script → design → squelettes fonctionne. Les squelettes ne chevauchent plus la barre de progression. La transition change bien les opacités (fantôme 1 → 0, vue 0 → 1) puis retire la classe.
- Non vérifié : le rendu exact image par image de la transition (l'échantillonnage était grossier).
