# SparkGen : restyle Magellan, suppression de la démo et de la mascotte, toasts

## Problème

L'écran Script et l'écran Design ne suivent pas le design system Magellan. La démo guidée et la mascotte alourdissent l'app. Les messages d'information, d'erreur et d'avertissement sont affichés en bandeaux inline, de façon incohérente.

## Approche

1. **Script** : titre centré en tête avec description, puis le bloc modèle, puis le bloc script. Composants DS via les re-exports de `packages/ui/src` (`Heading`, `Badge`, `MagellanCard`).
2. **Design** : même style que Script, en trois modes (choix, personnalisé, détection). Le libellé de statut inutile est retiré.
3. **Démo guidée** : retirée côté client et serveur (écran, données de démo, seed, tests, documentation).
4. **Mascotte** : retirée (composants, tests, rendus, styles). Le panneau vide de la timeline affiche un texte simple.
5. **Notifications** : un `NotifyProvider` / `useNotify()` affiche un toast Magellan (`@sparks/ui/Toast`) à la fois, en bas à droite.

## Décisions

- Le texte de progression reste en statut inline, il n'est pas transformé en toast.
- Seules les actions transitoires passent en toast. Les états persistants (job en erreur, annulé) et les erreurs de chargement restent inline.
- Les erreurs de formulaire (`ThemeForm`) et les erreurs dans une modale restent inline : un toast serait masqué par la modale ouverte (top layer).
- Une action lancée depuis une modale ferme la modale avant d'appeler `notify`.

## Fichiers principaux

- `apps/sparkgen/web/src/notify.tsx` (nouveau), `apps/sparkgen/web/src/main.tsx`
- `packages/ui/src/Toast.tsx` (nouveau), `Badge.tsx`, `Heading.tsx`, `MagellanCard.tsx`
- `apps/sparkgen/web/src/screens/` : Script, Design, Storyboard, Timeline, Video, History
- `apps/sparkgen/web/src/components/SceneDetails.tsx`
- `docs/design-system.md`

## Vérification

- `npm run sparkgen:build` : OK.
- `npm run sparkgen:test` : 159/159.
- Le toast n'a pas été vérifié dans le navigateur.
