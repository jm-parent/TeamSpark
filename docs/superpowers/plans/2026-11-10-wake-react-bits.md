# Wake : refonte complète avec react-bits

## Problème et intention
Refondre tout le front de Wake (`apps/wake/web`) avec le plus possible de composants react-bits (fonds WebGL, textes animés, cartes, micro-interactions). Le thème Sparks est abandonné pour Wake. Objectif de l'utilisateur : « voir jusqu'où on peut aller ».

**Contraintes conservées**
- Le parcours garde ses 5 étapes, dans le même ordre : Image → Style → Consigne → Génération → Résultat. Historique et Statistiques (admin) restent.
- La logique métier ne change pas : reprise par localStorage, interrogation régulière de l'API (polling), panneau des choix modifiables, `api.ts`.
- La connexion et la déconnexion passent toujours par le gateway (`/api/sparks/me`, `/auth/*`). Le serveur n'est pas touché.
- `prefers-reduced-motion` est respecté, le focus clavier reste visible, les attributs ARIA sont conservés.

## Décisions
- **Direction visuelle « cabine de projection »** : noir de cabine, faisceau tungstène ambré, grain de pellicule, amorce avec compte à rebours pendant la génération, repère de bobine à chaque changement d'étape. Détails dans `apps/wake/DESIGN.md`.
- **Composants react-bits** : version TS + Tailwind, copiés dans `web/src/bits/` depuis le registre `https://reactbits.dev/r/<Nom>-TS-TW.json`. Retenus : LightRays, Noise, Stepper, SplitText, ShinyText, DecryptedText, CountUp, SpotlightCard, ElectricBorder, TiltedCard, StarBorder, Magnet, AnimatedList, MagicBento, AnimatedContent, ClickSpark (étincelles au clic dans la page).
- **Nouvelles dépendances** : gsap, @gsap/react, motion, @hugeicons/react, @hugeicons/core-free-icons, polices @fontsource-variable. `@sparks/ui` est retiré de Wake.
- **Navigation** : Historique et Statistiques passent du menu du compte à des onglets dans l'en-tête. Le menu du compte est fait maison (identité, déconnexion).
- **Chargement à la demande** : Historique, Statistiques et LightRays, pour alléger le premier rendu.
- **Contexte produit déduit** (`apps/wake/PRODUCT.md`) : l'utilisateur n'était pas disponible pour l'entretien.

## Bascule « Classic Magellan » / « React Bits » (ajout du 2026-11-10)
- Un bouton dans l'en-tête permet de passer d'une interface à l'autre. Le choix est gardé dans `localStorage` (`wake.ui`, `React Bits` par défaut).
- L'interface d'avant la refonte (design Sparks / Magellan) est conservée telle quelle dans `web/src/classic/`. Seul l'en-tête reçoit le bouton.
- `main.tsx` charge à la demande une seule des deux interfaces (`mount.tsx` ou `classic/mount.tsx`), avec sa feuille de style. Changer de mode recharge la page, sinon les deux CSS globales se mélangeraient. Une génération en cours reprend après le rechargement (`wake.jobId`).
- `@sparks/ui` redevient une dépendance de Wake.
- Limite connue : la logique métier existe en double (`App.tsx` et `classic/App.tsx`). Toute correction de comportement doit être faite dans les deux.

## Todos

1. ✅ Copier ce plan dans le repo.
2. ✅ Installer react-bits et les dépendances.
3. ✅ Thème et en-tête (fond, navigation, compte).
4. ✅ Stepper piloté par la phase.
5. ✅ Étapes Image, Style, Consigne, panneau des choix.
6. ✅ Génération (amorce, CountUp, liste des étapes, journal) et Résultat (écran, téléchargements, `<dialog>`).
7. ✅ Historique (SpotlightCard + AnimatedContent) et Statistiques (MagicBento + CountUp).
8. ✅ Vérification : build, tests, parcours complet dans Chrome avec API simulée (bureau, mobile, mouvement réduit, focus).

## Notes
- Bundle principal : environ 640 Ko (217 Ko gzip), surtout gsap et motion. Piste si besoin : charger Génération et Résultat à la demande.
- Les composants de `web/src/bits/` sont des sources possédées : seuls les libellés ARIA du Stepper ont été traduits.
