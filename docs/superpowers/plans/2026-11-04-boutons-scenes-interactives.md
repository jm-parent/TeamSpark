# Boutons des scènes interactives : détection à la génération et placement manuel

## Problème

Une scène interactive doit afficher des boutons cliquables. Aujourd'hui, la détection des boutons (`measureZones` dans `server/video.mjs`) ne tourne qu'au moment de la génération de la vidéo interactive. Une erreur n'apparaît donc qu'à la fin, sans moyen de la corriger dans le storyboard.

## Approche

- Stocker la zone de chaque choix dans le storyboard : `choix[i].zone` = `{ x, y, w, h }` en pourcentages du cadre 1280×720.
- Lancer la détection automatiquement après la génération de la maquette d'une scène interactive (worker, `produceMockup`).
- Afficher un indicateur dans le panneau de détails quand une scène interactive est sélectionnée : boutons détectables, ou boutons à placer.
- En mode édition, placer à la main les boutons non détectés (une boîte par bouton, à déplacer et redimensionner sur l'aperçu).
- Bouton « Détecter à nouveau » dans le panneau.
- La génération vidéo interactive utilise les zones enregistrées et ne relance la détection que pour les boutons qui n'en ont pas.

## Décisions

- Régénération de la maquette : si la détection réussit, son résultat remplace la zone. Si elle échoue, la zone manuelle est conservée.
- Modification du libellé d'un choix : la zone de ce choix est retirée (elle ne correspond plus au texte).
- Placement manuel : boîtes à glisser et redimensionner.

## Fichiers

- `apps/sparkgen/server/storyboard.mjs` : validation de `choix[i].zone`.
- `apps/sparkgen/server/worker.mjs` : détection dans `produceMockup`, fusion des zones dans `saveMockups`.
- `apps/sparkgen/server/interactive.mjs` : `planStory` recopie la zone ; `renderInteractive` utilise les zones enregistrées.
- `apps/sparkgen/server/index.mjs` : route `POST /jobs/:id/scenes/:sceneId/detect`.
- `apps/sparkgen/web/src/api.ts` : type `Zone`, `detectZones`.
- `apps/sparkgen/web/src/components/SceneDetails.tsx` : indicateur et bouton « Détecter à nouveau ».
- `apps/sparkgen/web/src/screens/StoryboardTimelineScreen.tsx` : superposition des boîtes en mode édition.
- `apps/sparkgen/web/src/styles.css` : styles de l'indicateur et des boîtes.

## Étapes

1. Validation et type `Zone` (serveur et web).
2. Planification et rendu interactif : zones enregistrées prioritaires.
3. Détection automatique à la génération de maquette, fusion des zones.
4. Route de re-détection.
5. Indicateur dans le panneau de détails.
6. Placement manuel en mode édition.
7. Tests et vérification.
