# Mini-jeu pendant la génération — design

## Objectif

Rendre l'attente de plusieurs minutes dans Studio plus agréable, sans masquer la progression ni ralentir la génération du package. Le mini-jeu est facultatif : l'utilisateur choisit de l'ouvrir et peut le fermer à tout moment.

## Approches considérées

- **Modale intégrée (retenue)** : le jeu s'ouvre depuis l'écran de génération, qui reste visible derrière. L'utilisateur garde le contexte et peut revenir au suivi immédiatement.
- **Jeu inline** : le suivi et le jeu cohabitent dans la page, au prix d'un écran plus long et d'une progression moins visible.
- **Nouvel onglet ou fenêtre** : le jeu est isolé, mais l'utilisateur perd de vue l'état du package et doit revenir dans Studio.

## Expérience

Une petite icône représentant un dinosaure original apparaît sur l'écran de génération. Son libellé la présente comme une pause facultative. Elle ouvre une modale contenant un mini-runner simple, avec un personnage et un décor conçus pour Studio. Le jeu ne reprend pas les illustrations, le nom ou le style visuel du jeu intégré à Chrome.

Le jeu démarre après une action explicite. Le personnage saute avec Espace ou la flèche vers le haut; un contrôle tactile permet de jouer sur mobile. Il n'y a pas de son. La modale peut être fermée à tout moment, sans confirmation. La génération et son suivi continuent normalement en arrière-plan.

Le jeu ne conserve ni score ni progression après sa fermeture. Il ne modifie pas le package ni les étapes de génération. Quand le package est terminé, le comportement actuel est conservé : le récapitulatif remplace l'écran de génération.

## Architecture et flux

Le mini-jeu est un composant côté client de Studio, ouvert depuis `JobScreen`. Il réutilise les conventions visuelles et les styles du Studio, sans ajouter de dépendance, de route, de service serveur ou de persistance.

1. L'écran de génération affiche l'icône d'ouverture pendant qu'un job est en attente ou en cours.
2. Un clic, une activation clavier ou tactile ouvre la modale et démarre le mini-jeu.
3. La modale et son état de jeu sont locaux à l'interface; les événements du job continuent d'être traités normalement.
4. La fermeture détruit l'état temporaire du jeu et rend le focus à l'icône d'ouverture.
5. Si le job se termine, le flux existant affiche le récapitulatif, que la modale soit ouverte ou fermée.

## Accessibilité et erreurs

La modale a un nom accessible, un bouton de fermeture explicite, une navigation clavier et un focus géré à l'ouverture et à la fermeture. Le jeu est jouable au clavier et au toucher. Les animations respectent `prefers-reduced-motion`; aucun son automatique n'est utilisé.

Une erreur limitée au mini-jeu ne doit jamais affecter le job. Si le jeu ne peut pas s'initialiser, Studio affiche un message dans la modale avec la possibilité de la fermer et de continuer à suivre la génération.

## Hors périmètre

- Reproduire ou intégrer le jeu de Chrome, ses graphismes ou sa marque.
- Modifier le pipeline, la durée ou le statut de génération.
- Sauvegarder les scores, ajouter des comptes, des classements ou des récompenses.
- Ajouter du son, des dépendances ou des ressources distantes.

## Validation

- Vérifier que l'icône ouvre et ferme la modale sans interrompre le job.
- Vérifier le saut au clavier et au toucher, ainsi que le retour du focus après fermeture.
- Vérifier la réduction des animations et l'utilisation sur une fenêtre étroite.
- Vérifier que le récapitulatif normal s'affiche si le job finit pendant que le jeu est ouvert.
- Exécuter `npm run build -w apps/studio` et `npm test -w apps/studio`.
