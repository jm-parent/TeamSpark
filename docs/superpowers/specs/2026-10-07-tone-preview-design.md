# Aperçus vidéo des tons Brag

## Objectif

Aider les personnes qui remplissent le formulaire Studio « À la main » à distinguer visuellement les cinq tons prédéfinis avant de lancer une génération Brag.

## Expérience

Le choix d'un ton prédéfini affiche sous le sélecteur son aperçu vidéo de six secondes. Les cinq clips utilisent le titre « Aperçu du ton — [nom du ton] » et un contenu de démonstration commun, avec un rythme et un traitement visuel propres à chaque ton. Les vidéos sont muettes, lues en boucle, intégrées au formulaire et chargées uniquement pour le ton sélectionné.

L'aperçu n'apparaît qu'en mode « À la main ». « Aucun ton imposé » et « Personnalisé » n'affichent pas de clip prédéfini. Le choix, le prompt transmis au générateur et le parcours « Depuis un dépôt » restent inchangés.

## Architecture

Cinq MP4 versionnés dans `apps/studio/web/public/tone-previews/`, un fichier par valeur de préréglage existante. Le composant `Form` associe la valeur sélectionnée à son asset et affiche un lecteur vidéo HTML accessible au ratio 16:9. Le code conserve les valeurs de prompts existantes et ne change ni l'API ni le worker.

## Validation

Vérifier que les cinq MP4 sont lisibles et correspondent aux préréglages, que le formulaire ne montre que le clip choisi en mode manuel, et que les cas sans ton, ton personnalisé et mode dépôt ne montrent pas d'aperçu. Lancer le build Studio et vérifier le rendu dans le navigateur.
