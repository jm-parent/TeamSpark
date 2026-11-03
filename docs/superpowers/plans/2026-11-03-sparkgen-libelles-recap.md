# SparkGen : clarifier les libelles du recapitulatif

**Objectif :** garder les informations utiles a la relecture et a la decision, retirer le jargon du message principal et nommer clairement les sorties.

**Direction :** passe Impeccable `clarify`, sans refonte visuelle ni changement de generation. Le bouton "Génération" demande par l'utilisateur reste inchange. La validation n'a pas pu etre repondue ; appliquer la proposition ciblee.

- [x] Mettre les tests de parcours a jour pour verifier les nouveaux noms de telechargement, les durees cumulees, les onglets et la consequence du lancement.
- [x] Constater leur echec avant changement : 4 echecs sur les nouveaux messages absents.
- [x] Clarifier les messages du recapitulatif, de progression et de resultat ; reserver HyperFrames aux details techniques. Distinguer les anciens fichiers.
- [x] Renommer Chemins en Parcours et Interaction en Choix dans l'arbre du recapitulatif ; conserver les titres et libelles de choix de l'utilisateur. Raccourcir les durees en gardant un nom accessible.
- [x] Mettre a jour la documentation produit.
- [x] Verifier les tests, le build et le rendu desktop/mobile a 200 % de taille de texte.

Les labels Scène / Choix / Fin restent utiles : ils distinguent les roles sans dependre de la couleur. Les titres des scenes et les destinations restent intacts. Le nombre de segments et le nom du moteur ne changent pas la decision avant lancement et disparaissent du message principal.

## Verification et ajustement

- Retour utilisateur suivant : supprimer du recapitulatif les trois textes selectionnes (resume scenes/duree, duree dependant des choix et format de sortie), y compris l'equivalent MP4. Conserver l'avertissement de verrouillage, les durees par scene et les informations du resultat apres generation. Les tests exigent maintenant l'absence de ces textes avant lancement.
- Ajustement valide : regrouper le bouton Generation et le message "Les scènes seront verrouillées après le lancement.", ambre doux, icone d'information cerclee non interactive, sans encadre. Message a droite sur desktop et dessous sur mobile ; lien `aria-describedby` pour le bouton. Si le job est deja fige, afficher "Les scènes sont verrouillées.". Test du nouveau texte observe en echec avant modification ; positions reelles verifiees sur desktop/mobile. Icone SVG inline : la police Font Awesome n'est pas chargee sur cet ecran. Contraste ambre sur panneau sombre superieur a 10:1.

- 4 tests Playwright couvrent la copie, les deux modes, les erreurs, les telechargements et le rechargement. Captures inspectees en desktop et mobile, a 100 % et 200 % de taille racine.
- Le controle a 200 % a revele que la hauteur fixe du panneau ecrasait l'arbre a 2 px : regression reproduite, puis hauteur minimale de 240 px pour la zone de lecture et panneau extensible. Les tests exigent un arbre de 200 px minimum et des actions contenues dans le panneau.
- Build et type-check reussis. Aucun moteur de generation modifie.
- Limite existante : les cartes du graphe ont une geometrie fixe ; certains titres sont tronques avec le texte agrandi a 200 %. Les onglets Liste et Parcours permettent la relecture hors de ces cartes. Cette passe ne constitue pas un audit complet d'accessibilite du canevas.
