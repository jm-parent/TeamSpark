# Pluie de code sur les attentes de génération

## Problème et approche

Le fond du canevas de la timeline et de l'édition d'une scène reste tel quel. La pluie de code façon Matrix remplace uniquement les visuels d'attente de génération :

- la vignette « Génération en cours… » d'un nœud de la timeline (remplace l'image aux lignes rouges `generation-wait.png`) ;
- l'aperçu d'une scène en édition pendant la génération (remplace le GIF `PaintingLoader`).

Approche : un composant `MatrixRain` (canvas 2D, requestAnimationFrame) posé derrière le libellé, dans un hôte isolé à fond noir.

## Motion thesis (Impeccable, animate)

- **Moment focal :** la pluie de code qui tombe dans la vignette d'une scène en cours de génération.
- **Continuité :** la même pluie remplace le GIF d'attente de l'aperçu pendant l'édition d'une scène en génération.
- **Retour :** aucune animation de feedback ajoutée ; le libellé reste lisible par-dessus.
- **Budget :** canvas à 30 images/s maximum, DPR plafonné à 2, arrêt quand la vue est masquée ou hors écran.
- **Mouvement réduit :** une image fixe de pluie, sans boucle d'animation.

## Fichiers touchés

- `apps/sparkgen/web/src/components/MatrixRain.tsx` (nouveau) : canvas animé, pause hors écran, image fixe en mouvement réduit.
- `apps/sparkgen/web/src/screens/StoryboardTimelineScreen.tsx` : `<MatrixRain />` dans la vignette `.tl-thumb-generating` ; fond du canevas et de `.tl-edit` restaurés.
- `apps/sparkgen/web/src/screens/StoryboardScreen.tsx` : `SceneMedia` affiche la pluie pendant la génération, `PaintingLoader` supprimé.
- `apps/sparkgen/web/src/styles.css` : `.tl-thumb-generating` en hôte isolé noir, `.preview-placeholder.matrix-host` et libellé `.preview-placeholder-label` ; règles `.tl-matrix`, `.maquette-loader*` et `tl-generating-breathe` supprimées.
- `apps/sparkgen/web/src/assets/generation-wait.png` : supprimée (plus utilisée).

## Décisions

- Le fond du canevas et de l'édition reste comme avant ; la pluie n'apparaît que pendant une génération.
- Le libellé reste visible au-dessus de la pluie (`z-index: 1`, pastille sombre translucide dans l'aperçu).
- `PaintingLoader` et ses styles sont retirés, car ils n'ont plus d'usage.

## Vérification

- `npm run build` et `npm test` dans `apps/sparkgen` : 159/159.
- Le mock ne fournit pas de job en cours de génération : le rendu de l'état « en cours » n'a pas été capturé dans l'application.
