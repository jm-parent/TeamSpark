# Parcours « Présentation PowerPoint → vidéo Brag » — design

## Objectif

Permettre d'uploader un `.pptx` (support de présentation de projet) dans Studio et d'obtenir une vidéo Brag. C'est un 3ᵉ parcours (`deck`) à côté de `tech` et `general`, qui réutilise l'analyse IA et la génération existantes.

## Décisions

- Les slides jouent un rôle **hybride** : le texte et les notes alimentent le scénario ; les slides rendues en PNG sont disponibles comme captures, et l'IA propose celles à montrer.
- Rendu des slides : **LibreOffice dans le conteneur** (PPTX → PDF → PNG).
- Sélection : **auto, ajustable**. L'IA propose au plus 8 slides ; l'utilisateur peut décocher, réordonner et légender dans le récap avant génération.
- Approche retenue : parcours qui préremplit le formulaire existant (pas de pipeline ni de worker dédié).

## Flux

1. **Front.** `ChoiceScreen` ajoute la carte « Présentation PowerPoint » (`kind: 'deck'`). Une étape d'upload d'un `.pptx` remplace l'étape dépôt de `RepoStep`. L'écran de job existant affiche la progression de l'analyse.
2. **`POST /api/analyze-deck`** (multipart, limite 30 Mo). Vérifie la signature ZIP et la structure OOXML (`[Content_Types].xml`, `ppt/slides/`), puis crée un job `analyze` avec le fichier dans `deck/`.
3. **`apps/studio/server/deck.mjs`** (nouveau) :
   - `soffice --headless` convertit en PDF (timeout 120 s, profil et `HOME` jetables, sans réseau).
   - `pdftoppm` rasterise en `slides/NN.png` (40 slides max, largeur plafonnée).
   - `fflate` (déjà installé) lit le texte et les notes de chaque slide dans `deck.md`.
4. **Worker, mode `analyze`.** Un prompt « deck » lit `deck.md` et regarde les PNG. Il écrit `analysis.json` (champs actuels) plus `slides: [{ n, caption, reason }]`, 8 au plus, dans l'ordre narratif.
5. **Récap.** Champs préremplis, miniatures des slides proposées (décocher, réordonner, légende), puis le `POST /api/jobs` existant : les slides retenues deviennent les captures (`docs/screenshots/`). Le worker de génération n'est pas modifié.
6. **Dockerfile.** Ajout de `libreoffice-impress` et `poppler-utils`.

## Sécurité

- Le PPTX est une entrée non fiable : signature et type vérifiés, plafonds sur le nombre d'entrées du ZIP et sur la taille décompressée (anti zip-bomb).
- LibreOffice tourne sans réseau, sous l'utilisateur `studio` sans droits, en conversion headless (macros non exécutées).
- Le contenu extrait est une donnée pour l'IA, jamais une instruction (même convention que `docs/repo-context.md`).
- `guard.mjs` autorise la lecture de `deck/` et `slides/` en mode analyse uniquement.
- Un avis dans l'UI précise que le contenu du deck est envoyé aux modèles Copilot.

## Erreurs

Fichier invalide, conversion expirée ou deck vide : message en français affichable, sur le modèle de `RepoError`. Si l'analyse IA échoue, l'utilisateur garde un formulaire vide avec les slides disponibles, comme en parcours général.

## Tests

- `deck.test.mjs` : fixture PPTX minimale générée ; extraction du texte et des notes ; rejet des fichiers invalides ; plafonds.
- Conversion LibreOffice : test d'intégration, ignoré si `soffice` est absent.
- Validation côté `brief` de la sélection de slides (≤ 8, ordre, légendes).
