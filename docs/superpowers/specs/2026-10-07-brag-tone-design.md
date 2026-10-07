# Personnalisation du ton de Brag

## Objectif

Permettre de personnaliser le style de la vidéo dans les parcours « Depuis un dépôt » et « À la main », sans changer le comportement actuel lorsque l’utilisateur ne choisit aucun ton.

## Expérience

Dans les paramètres vidéo communs aux deux modes, proposer « Aucun ton imposé » par défaut, les cinq thèmes fournis et « Personnalisé » avec une description libre limitée à 500 caractères. Les choix prédéfinis transmettent exactement les prompts fournis.

## Flux des données

Le formulaire transmet un champ `tone`. `parseBrief` le nettoie et le limite à 500 caractères. `writeWorkspace` l’enregistre dans `studio-brief.json`. Le worker ajoute `--tone` à l’invocation `/brag` uniquement lorsqu’une valeur est présente, en demandant de l’appliquer au rythme, aux transitions, au motion design, à l’ambiance et au texte ou à la narration.

## Validation

Les tests serveur couvrent l’absence de ton, la préservation d’un ton personnalisé et sa persistance dans `studio-brief.json`. La suite serveur et le build Studio valident les intégrations.
