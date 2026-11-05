# Wake : sortie WebP animé et package ZIP

## Objectif
- La sortie finale de Wake est un WebP animé (`out/animated.webp`), produit à partir de la vidéo MP4 de l'agent.
- L'écran Résultat propose deux boutons icône + texte :
  - « Télécharger le WebP » ;
  - « Créer le package » : génère une archive ZIP (WebP + MP4) derrière une modal bloquante de progression.

## Décisions
- Le MP4 de l'agent reste inchangé. La conversion est faite côté serveur avec ffmpeg (`libwebp`, boucle infinie, sans audio) après une fin réussie, avant de passer le job en `done`. Un échec de conversion passe le job en erreur.
- Le prompt de l'agent ne change pas : il produit toujours le MP4, et le WebP est issu de l'étape ffmpeg.
- ZIP sans compression (STORE), car WebP et MP4 sont déjà compressés. Écrit à la main (`zip.mjs`), sans dépendance nouvelle.
- Progression du package en mémoire sur le job (`package: { status, progress, step, error }`), interrogée par le client toutes les 500 ms.
- Le bouton MP4 direct disparaît de l'écran Résultat : le MP4 reste disponible dans le package.
- L'aperçu avant/après affiche le WebP animé (`<img>`) au lieu de la vidéo.

## Étapes
1. [x] `apps/wake/server/webp.mjs` : conversion ffmpeg injectable, avec test.
2. [x] `apps/wake/server/zip.mjs` : écriture ZIP STORE, avec test.
3. [x] `jobs.mjs` : `webpPath`, `hasWebp`, état `package` exposé par `publicJob`.
4. [x] `app.mjs` : conversion dans `onEnd`, routes `/webp`, `/package` (POST et GET), 409 si un package est déjà en cours.
5. [x] Tests serveur (`wake.test.mjs`) : conversion, échec de conversion, package, 404 et 409.
6. [x] Front : `api.ts`, `ResultStep.tsx` (boutons icône + texte, modal `Dialog` bloquante), `BeforeAfter.tsx` (WebP).
7. [x] Validation : `npm run wake:test` (40 tests OK), `npm run wake:build` OK, conversion réelle avec ffmpeg (WebP animé : chunks ANIM/ANMF).

## Suivi
- À mettre à jour à chaque évolution du plan.
