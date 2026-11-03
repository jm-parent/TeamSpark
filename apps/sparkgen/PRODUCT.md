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
- Génération réelle via HyperFrames : export en `.zip` interactif ou `.mp4` linéaire.
- Usage en français.

## Capabilities and Constraints
- Storyboard linéaire ou interactif : une scène « Choix » propose plusieurs libellés, chacun relié à une cible (scène suivante). Une cible `null` bloque la génération vidéo.
- Le récapitulatif liste les scènes avec leur durée et les choix avec leur destination. Un seul bouton « Génération » sélectionne automatiquement la sortie.
- Les onglets « Arbre », « Liste » et « Parcours » servent à relire le storyboard. Les rôles « Scène », « Choix » et « Fin » restent visibles dans l'arbre, indépendamment de la couleur.
- Avant lancement, seul l'avertissement de verrouillage des scènes est conservé : placé près de « Génération », en ambre avec une icône d'information, il passe sous le bouton sur mobile. Il est lié au bouton pour les lecteurs d'écran. Pas de résumé scènes/durée, d'explication de la durée de lecture ni de message sur le format de sortie. Les téléchargements nomment le contenu et le format, et distinguent les anciennes versions.
- Avec au moins une scène interactive : segments rendus par HyperFrames sans nouvel appel IA, livrés dans un ZIP avec lecteur HTML autonome et manifeste. Décompresser puis ouvrir `index.html` pour suivre les choix.
- Sans scène interactive : un agent GitHub Copilot compose et rend un MP4 HyperFrames, sans voix ni musique, avec coût IA supplémentaire.
- Le lancement fige le storyboard, même après un échec. La progression (séquence ou étape en cours, temps écoulé) et les erreurs sont affichées ; entre deux séquences, la barre avance selon la durée moyenne mesurée, sans jamais dépasser la séquence suivante avant confirmation du serveur. Pendant la génération, le récapitulatif reste accessible sous « Relire le récapitulatif ». Le bouton permet de relancer après un échec, mais disparaît après succès. Les anciens téléchargements MP4 restent accessibles.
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
