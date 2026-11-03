# Plan : suivi de la génération vidéo (écran « Récapitulatif »)

## Problème
Dans `apps/sparkgen`, pendant la génération, l'écran `VideoScreen.tsx` affiche peu d'information :
- **Mode interactif** : une phrase (« Génération en cours : 0 / 6 séquences vidéo terminées ») et un grand vide. Pas de barre, pas d'étapes, pas de temps écoulé.
- **Mode linéaire HyperFrames** : le récapitulatif complet reste affiché, et le suivi des étapes (Composition / Vérification / Rendu) est replié dans « Détails de la génération ».
- **Ancien MP4 (frames)** : une barre de progression existe déjà (`.recap-progress`), mais elle est propre à ce mode.

## Brief de design (skill /impeccable shape)
Mode : **Operate** (outil d'application). Clarté et précision, pas d'expression nouvelle. On réutilise les tokens et composants existants de `styles.css` (`--accent`, `--accent-hi`, `--field`, `--line-hi`, `.meter`, `.hf-steps`, `.recap-progress`). Pas de nouveau monde visuel, pas d'élément décoratif.

1. **Utilisateur et besoin** : développeur, designer ou chef de projet qui attend plusieurs minutes. Il veut savoir si ça avance, à quelle étape, et s'il peut quitter l'écran.
2. **Résultat attendu** : en un coup d'œil, l'étape courante, la progression chiffrée, le temps écoulé et le message « vous pouvez quitter cet écran ».
3. **Direction retenue** (choix validés) :
   - **Titre** : « Génération en cours » pendant le rendu (au lieu de « Récapitulatif »). Les états « Échec » et « Vidéo prête » restent inchangés.
   - **Progression chiffrée** : une barre (`role="progressbar"`) avec « Séquence k / n » (interactif) ou « Étape x / 3 » (linéaire), et le pourcentage.
   - **Étapes** : liste ordonnée avec états ✓ / en cours (`aria-current="step"`) / à venir.
     - Linéaire : Composition → Vérification → Rendu (`HF_PHASES` existant).
     - Interactif : Séquences vidéo (k / n), puis Assemblage du lecteur et du ZIP.
   - **Séquence en cours** (si serveur autorisé) : « Séquence 3 : Scène « Choix » ».
   - **Temps écoulé** : compteur local depuis `startedAt`, mis à jour chaque seconde. Pas d'estimation de fin (pas de donnée fiable).
   - **Récapitulatif** : replié derrière « Relire le récapitulatif » (ouvre les onglets Arbre / Liste / Parcours, en lecture seule).
   - **Journal HyperFrames** : reste sous « Détails de la génération », fermé par défaut, ouvert en cas d'erreur (comportement actuel).
   - **Action secondaire** : « Retour au storyboard » reste disponible pendant le rendu.
4. **États** : lancement (« Lancement… »), rendu interactif, rendu linéaire, ancien MP4 (frames), erreur (étape en échec marquée ✕, alerte existante, bouton « Génération » de nouveau disponible), erreur de suivi (alerte existante, polling relancé).
5. **Responsive** : étapes en liste verticale sur tous les formats ; sur mobile (< 640 px), les boutons prennent toute la largeur.
6. **Accessibilité** : `role="progressbar"` avec `aria-valuenow`. Le `role="status"` n'est mis à jour qu'au changement d'étape (pas chaque seconde). Le compteur de temps n'est pas une région live. Animation de balayage désactivée avec `prefers-reduced-motion` (déjà le cas).
7. **Hors périmètre / anti-objectifs** : pas de nouvelle couleur, pas de mascotte, pas d'estimation de fin, pas de changement des écrans « Vidéo prête » et « Vidéo interactive prête ».

## Modifications techniques
1. **Serveur** (`apps/sparkgen/server`, si autorisé) :
   - `interactive.mjs` : `onProgress` (ligne ~277) émet aussi le titre de la première scène du segment, et une étape « assemblage » avant l'écriture du ZIP.
   - `index.mjs` : `writeInteractive` persiste ces champs dans l'état (`segment`, `segments`, `label`, `stage`).
   - `interactive.test.mjs` : test du nouveau champ `label`.
2. **Web** `apps/sparkgen/web/src/screens/VideoScreen.tsx` :
   - Nouveau composant `GenerationProgress` (barre, étapes, séquence courante, temps écoulé). Il remplace la phrase du mode interactif et la barre de l'ancien MP4 (même composant pour les trois modes).
   - Le rendu « busy » ne montre plus les onglets du récapitulatif, sauf via « Relire le récapitulatif ».
   - Un `useEffect` met à jour le temps écoulé chaque seconde pendant `generationBusy`.
   - Le `role="status"` contenant « Génération en cours » reste présent (utilisé par les e2e).
3. **Web** `apps/sparkgen/web/src/api.ts` : types `InteractiveState` (et `HyperframesState` si besoin) enrichis avec `label` et `stage` (si serveur autorisé).
4. **CSS** `apps/sparkgen/web/src/styles.css` : classes `.gen-progress`, `.gen-steps` (réutilise `.hf-steps` si possible) ; `.recap-progress` généralisé ou renommé, sans toucher les autres barres ; responsive < 640 px.
5. **Tests** `apps/sparkgen/e2e/generation.spec.ts` : adapter les assertions qui changent (titre, texte « 0 / 6 », disposition). Conserver : bouton « Génération » désactivé pendant le rendu, `role="status"` « Génération en cours », alerte d'erreur de suivi, relance après échec, liens de téléchargement.
6. **Documentation** : mettre à jour la ligne « La progression et les erreurs sont affichées » dans `apps/sparkgen/PRODUCT.md` (décrire les étapes, la séquence courante, le récapitulatif replié).

## Vérification
- `npm run build` dans `apps/sparkgen/web` (type-check et build Vite).
- Tests serveur : `node --test` sur `interactive.test.mjs` (et `index.test.mjs` si modifié).
- E2E : `generation.spec.ts` (Playwright), modes interactif et linéaire, avec et sans erreur.
- Contrôle visuel dans le navigateur (`npm run dev:mock`, port 5174) : bureau, 390 px, `prefers-reduced-motion` émulé, pendant le rendu et après erreur.
- Vérifier que les écrans « Vidéo prête » et « Vidéo interactive prête » ne changent pas.

## Décisions et hypothèses
- Application ciblée : `apps/sparkgen` (le seul candidat avec PRODUCT.md, et l'écran affiché correspond).
- Pas de `DESIGN.md` dans le projet : le skill s'appuie sur `styles.css` et le brief ci-dessus.
- Le mode linéaire n'a pas de progression par scène (un seul MP4 composé) : on s'en tient aux étapes HyperFrames.
- Règle d'équipe : à l'approbation, ce plan est copié dans `docs/superpowers/plans/2026-11-03-progression-generation-video.md` et committé avec le changement de code. Trailer Co-authored-by Copilot.
- Le skill `/impeccable craft-floor` est à charger avant toute édition d'UI.

## Notes
- Pas d'estimation de temps restant (pas de donnée fiable).
- Les points à confirmer à l'implémentation : format exact des événements d'étape dans `interactive.mjs`.

## Réalisation (écarts avec le plan)
- Le serveur n'émet que `label` (titre de la première scène du segment) dans `onProgress`. Les champs `stage` et la modification de `index.mjs` n'ont pas été nécessaires : l'étape d'assemblage est déduite de `segment >= segments` sans `label`.
- La liste des séquences terminées n'est pas affichée : leurs noms ne sont pas connus côté client. Seules les deux étapes (rendu des séquences, assemblage) sont listées.
- Le contrôle visuel dans le navigateur (bureau, 390 px) n'a pas encore été fait ; les tests e2e et unitaires passent.
