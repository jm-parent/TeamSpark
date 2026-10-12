# Réglage de la présence des images dans Brag

## Objectif

Permettre de doser la présence des images dans les scènes de la vidéo générée, sans changer le comportement habituel quand le réglage reste à sa valeur par défaut.

## Expérience

Dans l’étape « Style & durée », ajouter un curseur continu de 0 à 100, avec 50 par défaut. Le libellé indique que le réglage concerne toutes les images des scènes (captures, photos et illustrations), et non seulement les captures importées.

Une valeur basse demande à Brag de limiter les images et de privilégier les autres moyens visuels déjà adaptés à la scène. Une valeur élevée lui demande de davantage privilégier les images pertinentes. 50 conserve une approche équilibrée. Les extrêmes expriment une préférence, pas une règle de comptage ni l’obligation d’utiliser une image dans chaque scène.

Le curseur suit la persistance existante du brouillon. Sa valeur est visible au récapitulatif et reste présente lors de la réouverture d’une génération.

## Flux des données

Le formulaire transmet une valeur entière de 0 à 100. Le serveur la valide et utilise 50 quand le champ est absent, y compris pour les anciens brouillons. `writeWorkspace` la persiste dans `studio-brief.json`; le worker ajoute au prompt Brag une consigne qui traduit les valeurs basse, médiane et haute en niveaux de préférence, sans transformer la valeur en quota de scènes.

## Validation

Les tests couvrent la valeur par défaut, les limites 0 et 100, le rejet des valeurs hors plage ou non entières et la persistance dans `studio-brief.json`. Le build Studio vérifie le formulaire et le typage; les tests serveur valident le flux jusqu’au brief produit.
