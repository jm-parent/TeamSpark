# Plan : image animée d'attente sur la vignette « Génération en cours »

## Problème
Dans l'éditeur de storyboard (timeline des maquettes, `apps/sparkgen`), la miniature d'une scène en cours de génération affiche une case noire avec le texte « Génération en cours… ». On veut la remplacer par l'image 1 (fond rouge lumineux, fichier `Pasted Image.png`, 1144×768), animée en boucle.

## Cible
- App : `apps/sparkgen` (écran `StoryboardTimelineScreen.tsx`, vue « Maquettes : 0 / 4 »).
- Hors périmètre : état « En attente de génération » (case pointillée), état « Pas de maquette », `VideoScreen.tsx` (« Génération en cours » vidéo).

## Approche (skill /impeccable animate)
Motion thesis : une « respiration » lumineuse, pour signaler que le worker travaille, sans effet décoratif.
- **Focal** : l'image entière respire (opacité 0,7 → 1 et scale 1 → 1,04) sur 5 s en boucle.
- **Budget** : uniquement `transform` et `opacity`, pas de JavaScript.
- **Écart avec le plan initial** : la dérive latérale des ondes a été abandonnée pour garder une seule idée de mouvement.
- **Reduced motion** : `@media (prefers-reduced-motion: reduce)` → image statique, sans animation.

## Fichiers à modifier
1. `apps/sparkgen/web/src/assets/generation-wait.png` : copie de l'image 1 (nouveau fichier, optimisée si besoin).
2. `apps/sparkgen/web/src/styles.css` :
   - nouvelle classe `.tl-thumb-generating` (image en `background` `cover`, remplit `.tl-thumb` de 124 px) ;
   - `@keyframes` pour la lueur et la dérive ;
   - bloc `prefers-reduced-motion`.
3. `apps/sparkgen/web/src/screens/StoryboardTimelineScreen.tsx` (ligne ~836) : dans la branche `inProgressIds`, remplacer le `<span className="tl-thumb-empty">` par un bloc `tl-thumb-generating` (`role="img"`, `aria-label="Génération en cours"`). Les autres états gardent leur rendu actuel.
4. Documentation : aucune doc à mettre à jour, sauf si le plan d'équipe l'exige (voir ci-dessous).

## Décisions (validées)
- Technique : animation CSS sur l'image (pas de fichier animé pré-rendu).
- Texte « Génération en cours… » : conservé en superposition sur l'image.

## Vérification
- Build web de `apps/sparkgen` (vite build) et tests existants liés à la timeline (`timelineGraph.test.ts`, `sceneNavigation.test.ts`).
- Contrôle visuel dans le navigateur sur une scène en cours (desktop) ; vérifier le rendu avec `prefers-reduced-motion` émulé.
- Vérifier que les vignettes avec `html` (ScenePreview) et les états « En attente » ne changent pas.

## Notes
- Suivi du plan par l'équipe : à l'approbation, le plan est copié dans `docs/superpowers/plans/2026-11-03-image-attente-generation.md` et committé avec le changement (règle d'équipe).
- Commit : trailer Co-authored-by Copilot.
- Le skill impeccable demande de charger `reference/craft-floor.md` avant toute édition UI ; le contexte projet a déjà été chargé (cible à confirmer : `apps/sparkgen`).
