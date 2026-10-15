# Sparky, la mascotte de Studio — design

## Objectif

Donner un visage aux retours de Studio : un petit personnage pixel-art, **Sparky**, accompagne l'utilisateur sur toutes les pages connectées. Il annonce les erreurs et les indications, réagit à la saisie, « réfléchit » pendant les appels à l'IA et suit la progression. Il est personnalisable (couleur, chapeau, lunettes).

## Expérience

- Sparky vit dans une bande en bas de la page et s'y promène seul. Son design reprend la créature bleue à antennes de la maquette fournie, redessinée en SVG pixel-art (aucun asset distant, aucune dépendance).
- **Humeurs** (priorité décroissante) : déplacement > nourrissage > émotion > faim > réflexion > parole > sursaut > saisie > sommeil > repos.
  - **Émotions de résultat** (`sparkyReact`, durée courte, passent devant l'activité puis il reprend son travail ; l'émotion d'une erreur dure autant que sa bulle) :
    - `joy` (vidéo prête : bras levés, confettis, cœurs), `content` (étape ou travail terminé : yeux ^ ^, sourire, joues roses), `proud` (3 succès d'affilée : cape, poing levé, étincelles) ;
    - `sad` (1re erreur : larmes, antennes tombantes, sourcils tristes), `frustrated` (2e d'affilée : facepalm, yeux fermés, goutte), `angry` (3e et suivantes : sourcils en V, joues rouges, dents serrées, vapeur, tremblement) ;
    - `worried` (quota ≥ 90 % : sourcils inquiets, sueur, tremblement), `confused` (conseil IA en échec : tête penchée, « ? »).
  - Escalade par série, en mémoire de session : erreur 1 = triste, 2 = frustré, 3+ = énervé ; un succès après des échecs le soulage (`content`) puis le rend heureux ; une erreur isolée oubliée depuis 2 min ne compte plus. Une étape validée ne masque pas une émotion en cours.
  - **Faim** : quand des graines lui sont dues, il a faim (ventre qui gargouille, bulle de nourriture, bave) avant d'aller manger.
  - **Effort** : en plus de `typing` et `thinking`, un travail de plus de 45 s le rend concentré (`grinding` : sourcils, sueur), de plus de 3 min épuisé (`tired` : yeux clos, bâillement, antennes tombantes).
  - Saisie : un écouteur global `input` le fait taper sur un petit ordinateur portable ; il se met de profil, face à l'écran, les mains sur le clavier.
  - Réflexion : les états « occupé » existants (import, analyses, amélioration, job en cours) le font se retourner (~600 ms après le début) : il nous tourne le dos, éclairé par son écran, avec rouages et points de réflexion. Chaque occupation porte un `{ quoi, pourquoi }` fixe (`useSparkyBusy(on, activité)`). Un clic sur Sparky occupé ne propose pas le menu : il se retourne et dit en bulle ce qu'il fait et pourquoi (`sparkyExplain`), puis retourne travailler.
  - Sommeil : après 30 s sans activité (souris, clavier, défilement, tactile), s'il est au repos, il s'endort (yeux fermés, bulle au nez, « zZz »). Il ne dort jamais en plein travail. Toute activité le réveille en sursaut (saut, yeux écarquillés, « ! ») avant qu'il reprenne son humeur.
  - Parole : une bulle de dialogue ; les erreurs sont en `role="alert"` et restent jusqu'à fermeture, les indications se retirent seules.
- **Erreurs** : dites par Sparky, plus affichées inline. Si Sparky est masqué dans les réglages, le message revient inline.
- **Indications** : le texte reste dans la page ; Sparky ajoute une phrase fixe par étape (une fois par session) et réagit à la fin d'une génération.
- **Clic** : menu avec « Nourrir » (animation pure, rien de persistant) et « Que dois-je faire ? ».
- **Conseil IA** : une phrase de conseil, et éventuellement un élément à montrer. Sparky se rend à l'élément, le met en surbrillance et le désigne, puis revient en bas.
  - Moyen de déplacement selon la distance : **échelle** (proche), **ailes** (moyen), **jetpack** (haut ou lointain) ; à pied si l'élément est au niveau du sol.
- **Personnalisation** : bouton « Sparky » dans l'en-tête → dialogue avec aperçu (6 couleurs, 5 chapeaux, 3 paires de lunettes, afficher/masquer, réinitialiser). Enregistré dans `localStorage`, comme le thème.

## Architecture

Client (`apps/studio/web/src/`) :
- `sparkyStore.ts` : catalogue et préférences validés, `pickMood`, `pickGear`, mini-store (`useSyncExternalStore`) et API (`sparkySay`, `sparkyDismiss`, `useSparkyBusy`, `sparkyContext`, …). Sans accès DOM à l'import, testable avec `node --test`.
- `SparkyArt.tsx` : sprite en calques (corps, yeux, antennes, chapeaux, lunettes, clavier, ailes, jetpack).
- `Sparky.tsx` : bande fixe, promenade, bulle, menu, nourrissage, trajet vers un élément.
- `SparkySettings.tsx` : réglages dans l'en-tête.
- `Err.tsx` : remplace les `<p className="error" role="alert">` ; envoie à Sparky ou rend l'ancien paragraphe.
- Les éléments montrables portent `data-sparky="<id>"`.

Serveur (`apps/studio/server/`) :
- `sparky.mjs` calqué sur `improve.mjs` : session Copilot sans outil, prompt avec données entre balises, sortie JSON `{ text, target }`.
- `POST /api/sparky-advice` : 4 Ko max, authentifié, une requête à la fois par compte (429), erreur → 502.

## Confidentialité du conseil

Le serveur ne reçoit que : l'étape (liste blanche), les identifiants des champs remplis (liste blanche), les identifiants des éléments montrables présents (liste blanche) et la dernière erreur affichée (tronquée à 200 caractères). Jamais le contenu saisi. La cible renvoyée par le modèle est revalidée côté serveur et côté client.

## Accessibilité

- Bulle `role="alert"` (erreur) ou `role="status"` ; Sparky est un bouton ; menu et dialogue navigables au clavier, focus rendu à la fermeture.
- `prefers-reduced-motion` : pas de promenade ni de trajet ; surbrillance et bulle uniquement. Sommeil, sursaut et travail restent des poses fixes (zZz, « ! », halo sans animation).
- Le conseil nomme toujours l'élément montré ; le focus n'est jamais déplacé de force.

## Œuf de Pâques : les graines

5 clics en moins de 2 s sur la jauge de quota (menu du compte) font tomber sur le sol de Sparky 1 graine par % de quota **restant** (rien pour un compte illimité, Foundry ou sans quota connu). Les graines ont une mini-physique (gravité, rebonds, friction ; un clic les fait sauter et bouscule leurs voisines) et persistent dans `localStorage` (`studio-sparky-seeds`). Le quota est relu au démarrage, à la fin de chaque activité de Sparky puis chaque minute : Sparky marche jusqu'aux graines en trop et les mange pour que leur nombre reste proportionnel au quota restant (à 100 % consommé, plus aucune). Un nouveau déclenchement remplace les graines ; avec `prefers-reduced-motion` elles sont posées directement. Code : `seedsStore.ts`, `SparkySeeds.tsx`.

## Hors périmètre

Sauvegarde serveur des préférences, faim ou humeur persistante, sons, textes générés par l'IA hors conseil, question libre, envoi du contenu saisi, Sparky sur la page de connexion.

## Validation

- `npm test -w apps/studio` : `pickMood`, `pickGear`, validation des préférences, prompt et nettoyage du conseil.
- `npm run build -w apps/studio`.
- Vérification dans le navigateur : promenade, saisie, réflexion, erreur en bulle, nourrir, conseil avec trajet, réglages persistés, mouvement réduit, fenêtre étroite.
