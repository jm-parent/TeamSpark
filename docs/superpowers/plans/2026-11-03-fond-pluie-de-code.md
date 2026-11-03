# Fond « pluie de code » sur le storyboard et l'édition d'une scène

## Problème et approche

Le fond à points du canevas de la timeline (SparkGen, écran Storyboard) devient une pluie de code façon Matrix. Le même fond doit apparaître quand on double-clique une scène et que l'aperçu remplace le canevas.

Approche : un composant `MatrixRain` (canvas 2D, requestAnimationFrame) posé derrière le contenu. Il est scopé aux deux vues du storyboard via la classe `tl-matrix`, pour ne pas toucher le récapitulatif ni le squelette, qui réutilisent `.tl-viewport`.

## Motion thesis (Impeccable, animate)

- **Moment focal :** la pluie de code qui tombe derrière la timeline.
- **Continuité :** le double-clic sur une scène garde la même pluie derrière l'aperçu, donc on reste dans le même monde visuel.
- **Retour :** aucune animation de feedback ajoutée ; les nœuds et l'aperçu restent lisibles par-dessus.
- **Budget :** canvas à 30 images/s maximum, DPR plafonné à 2, arrêt quand la vue est masquée ou hors écran.
- **Mouvement réduit :** une image fixe de pluie, sans boucle d'animation.

## Fichiers touchés

- `apps/sparkgen/web/src/components/MatrixRain.tsx` (nouveau) : canvas animé, pause hors écran, image fixe en mouvement réduit.
- `apps/sparkgen/web/src/screens/StoryboardTimelineScreen.tsx` : `tl-matrix` et `<MatrixRain />` sur le canevas et sur l'édition d'une scène.
- `apps/sparkgen/web/src/styles.css` : règle `.tl-matrix` (fond noir, contexte d'empilement isolé) et bouton de fermeture lisible sur fond sombre.

## Décisions

- Le fond à points du canevas est remplacé par la pluie dans le storyboard uniquement.
- Les nœuds gardent leur fond semi-opaque, donc le texte reste lisible.
- Le bouton de fermeture de l'édition prend un fond sombre translucide, pour rester lisible quel que soit le thème.

## Vérification

- `npm run build` et `npm test` dans `apps/sparkgen`.
- Capture du canevas et du double-clic dans l'application, avec et sans `prefers-reduced-motion`.
