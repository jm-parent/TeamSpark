# Design system Magellan

Ce document décrit comment les applications du monorepo utilisent le design system Magellan (`@magellan/design-tokens` et `@magellan/ui-react`).

## Accès aux paquets

Solution temporaire : le feed Azure Artifacts `magellan-design-system` est privé. En attendant sa publication, les trois paquets épinglés sont versionnés dans [vendor/magellan/](../vendor/magellan/) et déclarés en `file:` à la racine ([package.json](../package.json)). Aucun token n'est donc nécessaire pour `npm ci`, ni en local, ni en CI, ni dans les builds ACR.

- `@magellan/design-tokens@1.7.0`, `@magellan/icons@1.2.0`, `@magellan/ui-react@1.7.2`.
- Les Dockerfiles des apps (`apps/sparks`, `apps/studio`, `apps/sparkgen`) copient `vendor/` avant `npm ci`.
- Le [.npmrc](../.npmrc) déclare toujours le registre `@magellan` et lit `NODE_AUTH_TOKEN`. Il n'est plus sollicité tant que les paquets sont en `file:`.

Mise à jour d'une version : remplacer le tarball dans `vendor/magellan/` (`npm pack` depuis le paquet installé ou le feed), mettre à jour la déclaration `file:` de la racine, puis `npm install --package-lock-only` et contrôler `git diff package-lock.json`.

Retour au registre public (une fois les paquets publiés sur npmjs) :
1. Retirer les `dependencies` `file:` de la racine et supprimer `vendor/magellan/`.
2. Retirer `COPY vendor vendor` des trois Dockerfiles.
3. Déclarer les versions dans les workspaces (déjà présentes) et lancer `npm install` pour régénérer le lock.
4. Retirer la section `@magellan` du `.npmrc` si le registre public n'en a plus besoin.

Historique : le feed privé exigeait un PAT (scope *Packaging: Read*) dans `NODE_AUTH_TOKEN`, à renouveler avant expiration. Sans cette variable, `npm install` échouait en `E401`, et le build ACR des apps échouait de la même façon.

## Versions

- `packages/ui` déclare `@magellan/design-tokens@^1.7.0` et `@magellan/ui-react@^1.7.2`. `apps/teamspark` déclare `@magellan/design-tokens@^1.7.0`. Le lock fige `1.7.0` (tokens) et `1.7.2` (ui-react).
- Un `npm install <paquet>@^1.7.0 -w <workspace>` peut faire monter la version résolue et modifier l'arbre hoisté. Préférer une version exacte (`@1.7.0`), puis contrôler `git diff package-lock.json`.

## Architecture

- [packages/ui/src/magellan-bridge.css](../packages/ui/src/magellan-bridge.css) importe les tokens, les polices et les styles du DS. Il mappe les variables Sparks (`--canvas`, `--accent`, `--text`, etc.) sur les tokens Magellan pour les thèmes `magellan` et `magellan-sombre`.
- [packages/ui/src/theme.css](../packages/ui/src/theme.css) importe ce pont. Les applications importent `@sparks/ui/theme.css`.
- Le schéma sombre des tokens s'active avec `data-mgl-color-scheme="dark"` sur `<html>`.
- Un bloc « suivre le thème » (`:root:not([data-theme^='magellan'])`) remappe les tokens du DS sur les variables Sparks pour les autres thèmes (Ambre, Océan, Forêt).
- `MagellanProvider` n'est pas utilisé : il entrerait en conflit avec `ThemePicker`.
- Les polices viennent de `@magellan/design-tokens/css/fonts.css`. Google Fonts a été retiré des applications.

## Composants

Les applications importent les composants DS par des fichiers de re-export dans `packages/ui/src`, jamais directement depuis `@magellan/ui-react` :

| Import | Usage |
|---|---|
| `@sparks/ui/Button` | Boutons. `appearance` : `primary` (défaut), `secondary`, `ghost`, `danger`, `destructive`. |
| `@sparks/ui/IconButton` | Boutons icône seule. Toujours un `aria-label`. |
| `@sparks/ui/Input` | Champs texte. Prop `invalid`. |
| `@sparks/ui/Textarea` | Zones de texte. Prop `invalid`. |
| `@sparks/ui/ConfirmationDialog` | Confirmation modale (remplace `window.confirm`). Props `open`, `title`, `description`, `confirmLabel`, `cancelLabel`, `onConfirm`, `onOpenChange`, `dismissible`. Le bouton de confirmation est en apparence `danger`. |
| `@sparks/ui/Dialog` | Modale générique (`open`, `title`, `description`, `footer`, `onOpenChange`, `closeLabel`, `dismissible`). À utiliser quand l'apparence du bouton de confirmation doit être autre que `danger`. |
| `@sparks/ui/Heading` | Titres. Props `level` (1 à 6) et `size` (`xlarge`, `large`, `medium`, `small`, `xsmall`, `xxsmall`). |
| `@sparks/ui/Badge` | Étiquettes. Prop `tone` : `neutral` (défaut), `info`, `success`, `warning`, `error`. |
| `@sparks/ui/Toast` | Notification éphémère. Props `open`, `tone` (`info`, `success`, `warning`, `error`), `title`, `onOpenChange`, `duration`. Non positionnée : l'hôte la place. Dans SparkGen, passer par `useNotify()` (voir ci-dessous). |
| `@sparks/ui/MagellanCard` | Carte DS (`Card`, avec `Card.Header`, `Card.Body`, `Card.Footer`). Le nom `Card` est déjà pris par la carte Tailwind locale `@sparks/ui/Card`, d'où ce fichier distinct. |

Points de vigilance :
- Le `Button` DS met `type="button"` par défaut. Dans un `<form>`, passer `type="submit"` explicitement.
- Le `Select` DS est un combobox personnalisé, pas un `<select>` natif. Aucun `<select>` n'est migré pour l'instant.
- Les classes Sparks existantes (`.ach-close`, `.canvas-zoom`, etc.) restent sur les composants DS via `className`. Elles peuvent surcharger le style DS : vérifier visuellement.
- Le DS a un en-tête `navigation` avec `overflow-x: auto`. Le fil d'Ariane est donc placé dans le slot `brand`.

Notifications (SparkGen) :
- Les messages d'information, d'erreur et d'avertissement d'une action passent par un toast : `const notify = useNotify(); notify('error', message)` (`web/src/notify.tsx`). Un seul toast est visible à la fois.
- Le toast est rendu dans le DOM principal : il est masqué derrière une modale ouverte (`showModal`). Une action lancée depuis une modale doit donc fermer la modale avant d'appeler `notify`.
- Restent en ligne : les états persistants (erreur de job, échec de chargement), les erreurs de formulaire et les erreurs à l'intérieur d'une modale.

## Documentation des composants (Storybook MCP)

Le Storybook du design system est exposé en serveur MCP, déclaré dans [.mcp.json](../.mcp.json) sous le nom `storybook-mcp` (URL : `https://orange-field-0870e9b0f.3.azurestaticapps.net/api/mcp`). Aucun secret n'est requis.

Outils disponibles :

- `docs-list` : liste les composants et les identifiants de documentation. Le paramètre `withStoryIds: true` ajoute les identifiants de stories.
- `docs-show` : documentation d'un composant (exemples et définitions TypeScript des props).
- `docs-show-story` : détail d'une variante, par `storyId` (préféré) ou par `componentId` + `storyName`.

Workflow à suivre avant d'utiliser un composant Magellan :

1. Appeler `docs-list` pour trouver le bon composant, et vérifier qu'un composant existant ne couvre pas déjà le besoin.
2. Appeler `docs-show` pour connaître ses props réelles.
3. Appeler `docs-show-story` si une variante précise est nécessaire.

Ne jamais inventer une prop à partir du nom du composant ou d'une autre bibliothèque. Si une prop n'est pas documentée, elle n'existe pas : le signaler plutôt que de la supposer.

Le Storybook peut documenter une version de Magellan différente de celle vendorisée (voir [Versions](#versions)). En cas d'écart, la documentation fait foi pour l'API, et le lock du dépôt reste la référence pour le rendu.

## Ce qui reste brut, volontairement

- Cases à cocher, boutons radio, champs fichier, `range`, `color` : pas d'équivalent DS.
- Liens stylés en bouton (`<a class="btn">`) : ce sont des liens, pas des boutons.
- Onglets, toggles segmentés et contrôles de canevas à CSS spécifique.
- Entrées du menu partagé `AccountMenu`, rendues par le composant partagé.

## Validation

Depuis la racine du monorepo :

```bash
npm run sparks:build
npm run sparkgen:build
npm run sparkgen:test
npm run studio:build
npm test -w apps/studio
npm run build -w apps/teamspark
npm test -w apps/teamspark
```

Vérifier visuellement les thèmes Magellan clair et sombre, puis Ambre, Océan et Forêt, car les tests ne couvrent pas le rendu.
