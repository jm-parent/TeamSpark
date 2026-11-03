# SparkGen : storyboard éditable puis génération vidéo — design

## Objectif

SparkGen est une app indépendante (`apps/sparkgen`) qui transforme des entrées hétérogènes (PowerPoint, Word, images, texte) en storyboard généré par IA. L'utilisateur édite le storyboard scène par scène, le valide, puis lance la génération de la vidéo. La voix off est reportée à un sous-projet ultérieur.

## Décisions

- **Périmètre V1** : storyboard et éditeur (sous-projet 2), validation puis rendu (sous-projet 3). Multi-entrées complet et voix off hors V1.
- **Entrées V1** : PowerPoint (`.pptx`), Word (`.docx`), images (PNG, JPEG, WebP), texte libre et consignes. Dossier et code hors V1.
- **Champs d'une scène** : `titre`, `duree`, `message`, `texte_ecran`, `visuel`. Pas de champ voix off.
- **Actions de l'éditeur** : ajouter une scène, supprimer une scène, réordonner, régénérer une scène, changer le visuel, instruction globale qui régénère le storyboard.
- **Disposition de l'éditeur** : liste verticale de cartes, une carte par scène.
- **Contraintes de durée** : total ≤ 360 s, pas de minimum de total, durée d'une scène entre 5 s et 60 s, pas de plafond de nombre de scènes. La barre de total est visible en permanence.
- **Limites existantes** : `LIMITS` de `apps/studio/server/brief.mjs` (40–120 s) restent inchangées pour Studio. SparkGen définit ses propres bornes.
- **Génération** : un job `storyboard`, avec un mode de worker dédié, produit `storyboard.json`. Le serveur valide ce fichier. L'éditeur modifie ce même JSON. Au rendu, le JSON validé est figé dans le dossier du job, et le worker le suit scène par scène (mode A, sans re-planification).
- **Options de rendu** (ton, langue, logo, part des images) : réglées à l'étape de validation, pas sur le formulaire d'entrée.
- **Brouillon** : le storyboard en cours d'édition est sauvegardé automatiquement, comme les autres parcours.
- **Lien avec Studio** : la carte SparkGen de la page d'accueil de Studio ouvre l'app. Seule modification dans Studio : `apps/studio/web/src/Home.tsx` (ajout de `href`, retrait du badge « Bientôt disponible »).
- **Réutilisation du code** : les morceaux utiles de Studio sont copiés (protocole du worker, extraction PPTX, garde de fichiers). Pas d'import depuis `apps/studio` ni de package partagé. Chaque app évolue sans dépendre de l'autre.
- **Emplacement et stack** : `apps/sparkgen` dans le workspace npm (`apps/*` existant). Scripts racine `sparkgen:dev`, `sparkgen:build`, `sparkgen:test`, sur le modèle de `studio:*`. Stack identique à Studio : React + Vite, serveur Hono, `@github/copilot-sdk`, `fflate` pour lire pptx et docx.

## Modèle de données

`storyboard.json` :

```json
{
  "version": 1,
  "status": "draft",
  "options": { "ton": "", "langue": "fr", "logo": "ai", "imageUsage": 50 },
  "scenes": [
    {
      "id": "s1",
      "titre": "Introduction",
      "duree": 12,
      "message": "Présenter le problème",
      "texte_ecran": "Le constat",
      "visuel": { "type": "image", "source": "inputs/schema.png" }
    }
  ]
}
```

- `status` passe de `draft` à `validated` à la validation. Un storyboard validé est figé.
- Bornes validées côté serveur : `duree` entière de 5 à 60 ; somme des durées ≤ 360 ; `id` unique ; `titre` et `message` non vides.
- `visuel.type` : `image` (fichier d'entrée), `texte` (carte générée), `aucun`.

## Flux

1. **Formulaire d'entrée.** Fichiers multiples (pptx, docx, images) et zone de texte pour le contenu et les consignes. Envoi vers `POST /api/sparkgen/inputs`, qui crée un dossier de job et y range les fichiers.
2. **Job `storyboard`.** Le worker extrait le contenu de chaque entrée (texte et notes pour pptx, texte pour docx, images référencées). Il appelle le modèle Copilot, qui renvoie le JSON. Le serveur valide le JSON et l'écrit dans le dossier du job.
3. **Éditeur.** Le front lit `storyboard.json` et affiche une carte par scène, avec la barre de total. Chaque modification déclenche un enregistrement du brouillon (`PUT /api/sparkgen/jobs/:id/storyboard`, validation serveur à chaque écriture).
4. **Régénération.** Une scène régénérée ou l'instruction globale passent par un job `storyboard` court. Seule la scène ciblée est remplacée (ou tout le storyboard pour l'instruction globale).
5. **Validation.** Le formulaire d'options (ton, langue, logo, part des images) s'affiche. `POST /api/sparkgen/jobs/:id/validate` passe `status` à `validated` et fige le fichier.
6. **Job `render`.** Le worker lit le storyboard figé et génère la vidéo scène par scène, sans re-planifier. Il produit la vidéo et l'archive comme les parcours existants.

## Architecture

- **Serveur** (`apps/sparkgen/server/`) : Hono, un job à la fois par compte, lancement du worker en processus enfant avec protocole stdin/stdout en JSON lignes, comme Studio.
- **Worker** : modes `storyboard` et `render`, sélectionnés par variable d'environnement, comme `STUDIO_MODE` dans Studio.
- **Front** (`apps/sparkgen/web/`) : trois écrans (entrée, éditeur, rendu). Pas de routeur lourd.
- **Extraction** : pptx et docx lus avec `fflate` (ZIP et XML). Texte, notes et images référencées sont écrits dans des fichiers texte du dossier de job.

## Sécurité

- Uploads limités en taille (ordre de grandeur de l'analyse de deck de Studio : 30 Mo au total) et en types (pptx, docx, images).
- Signature ZIP et structure OOXML vérifiées. Plafonds sur le nombre d'entrées et la taille décompressée (anti zip-bomb).
- Le worker ne lit que le dossier du job. Aucun chemin fourni par l'utilisateur n'est lu tel quel.
- Le contenu extrait est une donnée pour l'IA, jamais une instruction.
- Un avis dans l'UI précise que le contenu envoyé est traité par les modèles Copilot.
- Token GitHub transmis par stdin au worker. Aucun secret dans le code.

## Erreurs

- JSON IA invalide ou hors bornes : un nouvel essai, puis message d'erreur explicite. Le dernier brouillon valide reste disponible.
- Échec du rendu : job en échec, storyboard validé conservé pour relance.
- Fichier illisible : erreur ciblée sur ce fichier, les autres entrées restent utilisables.
- Modification refusée par le serveur (durée hors bornes, total dépassé) : l'éditeur affiche la règle violée et n'enregistre pas.

## Tests

- Validation du storyboard (`node --test`) : bornes 5 et 60 s, total 360 s, champs obligatoires, ids uniques, réordonnancement.
- Extraction pptx et docx sur des fixtures minimales générées dans le test.
- Rejet des fichiers invalides et respect des plafonds.
- Test manuel de bout en bout : formulaire, storyboard, édition, validation, rendu.

## Storyboard interactif

Une scène de type `interactive` pose une question avec deux choix (`choix`, chacun avec `libelle` et `cible`). Chaque scène a un `suivant` optionnel : absent = scène suivante de la liste, `null` = fin, sinon id d'une scène ou d'une fin. Les fins (`sorties`) sont une liste à part : sans `suivant`, la fin affiche une carte finale ; avec, elle rejoint une scène.

Détection depuis le script : le plan IA crée une scène `interactive` (2 à 4 `choix`) quand le script décrit un choix pour le spectateur ou une scène à deux sorties. Une cible que le script ne précise pas reste à `null` (sortie vide) ; une cible inconnue du plan déclenche le nouvel essai. « Améliorer avec l’IA » met en avant ces scènes quand elles apportent au message (format `interactive : … Choix : « libellé » → Scène M`), sans changer le sujet ; une arrivée non donnée s’écrit « sans suite ».

Génération (`POST /jobs/:id/interactive`) : chaque segment linéaire devient un MP4 (même moteur Playwright + ffmpeg que la vidéo). Le paquet contient `segment-N.mp4`, `story.json`, un `index.html` autonome (manifeste intégré, lecture en file:// sans serveur) et `interactive.zip` (store, sans compression). Le lecteur joue le segment, affiche les deux choix, puis enchaîne sur la cible choisie. Quand chaque bouton de choix a été repéré à la dernière image de la scène interactive (libellé retrouvé dans la maquette, boîte mesurée en pourcentages du cadre 1280×720, stockée dans `choix[].zone`), le choix est posé sur ce bouton : zone transparente à contour fin au survol. Sinon les pilules restent en bas du cadre. HyperFrames n'est pas utilisé pour ce format.

Édition : `PATCH /jobs/:id/scenes/:sceneId` accepte `type`, `choix` et `suivant` (`''` rétablit la scène suivante par défaut). `PUT /jobs/:id/sorties` remplace les fins. Une scène ou une fin référencée ne peut pas être supprimée.


- Le « storyboard de la session précédente » mentionné au départ n'a pas été retrouvé dans la session store ni dans le dépôt. Le format est donc neuf. À confirmer si un format existant doit être repris.
- Voix off : sous-projet 4, à spécifier séparément.
