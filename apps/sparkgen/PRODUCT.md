# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Développeurs, designers et chefs de projet. Ils veulent présenter une idée ou un projet, ou créer des vidéos interactives à visée de formation, sans monter la vidéo à la main. L'éditeur de storyboard, assisté par l'IA, permet de produire une vidéo complète.

## Product Purpose
SparkGen (écran « StoryBoard ») transforme un script en storyboard, puis en vidéo. Le parcours est : Script → Storyboard → Récapitulatif (« Vidéo ») → génération. Le succès, pour l'utilisateur, est de relire le storyboard et de lancer la génération sans surprise.

## Positioning
La possibilité d'intégrer des étapes interactives. Un scénario interactif ne se limite pas à Oui/Non : une étape peut proposer plusieurs réponses, chacune menant à une suite différente.

## Operating Context
- Lancement local : `npm run dev:mock` dans `apps/sparkgen` (données factices, web sur le port 5174, API sur 3002).
- Génération réelle via les modèles GitHub Copilot et le rendu HyperFrames ; export en `.zip`.
- Usage en français.

## Capabilities and Constraints
- Storyboard linéaire ou interactif : une scène « Choix » propose plusieurs libellés, chacun relié à une cible (scène suivante). Une cible `null` bloque la génération vidéo.
- Le récapitulatif liste les scènes avec leur durée (total affiché), les choix avec leur destination, et lance soit la vidéo, soit le storyboard interactif.
- Les libellés des choix doivent apparaître tels quels dans la maquette ; un écart produit l'erreur « Choix introuvable dans la maquette ».
- Undecided : limites de durée, nombre maximal de scènes.

## Brand Commitments
Aucun engagement de marque confirmé. L'identité visuelle de TeamSpark (mascotte Sparky, logo) appartient au portail et à Studio ; non confirmée pour SparkGen.

## Evidence on Hand
- Captures factices générées avec `npm run dev:mock` ; pas de retours utilisateurs.
- Absence : aucune donnée réelle d'usage ni de test utilisateur confirmée. Ne pas en inventer.

## Product Principles
- Relecture avant rendu : l'utilisateur voit ce qui sera produit avant de lancer la génération.
- Chaque choix mène quelque part : un libellé sans cible n'est jamais accepté silencieusement.
- Le même outil sert à présenter un projet et à former ; la mise en forme reste simple pour des non-spécialistes de la vidéo.

## Accessibility & Inclusion
Non défini par l'utilisateur. À défaut : contraste suffisant et états de chargement/erreur explicites.
