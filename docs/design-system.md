# Design system Magellan

Ce document décrit comment les applications du monorepo utilisent le design system Magellan (`@magellan/design-tokens` et `@magellan/ui-react`).

## Accès aux paquets

Les paquets sont publiés sur le feed Azure Artifacts `magellan-design-system`. Le fichier [.npmrc](../.npmrc) déclare le registre `@magellan` et lit le token depuis la variable d'environnement `NODE_AUTH_TOKEN`.

- Le token (scope *Packaging: Read*) est une variable d'environnement utilisateur. Ne jamais l'écrire dans un fichier versionné.
- Sans cette variable, `npm install` échoue en `E401`.
- En CI, la même variable doit être fournie comme secret.
- Le PAT a une date d'expiration : la renouveler avant qu'elle n'arrive à échéance.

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

Points de vigilance :
- Le `Button` DS met `type="button"` par défaut. Dans un `<form>`, passer `type="submit"` explicitement.
- Le `Select` DS est un combobox personnalisé, pas un `<select>` natif. Aucun `<select>` n'est migré pour l'instant.
- Les classes Sparks existantes (`.ach-close`, `.canvas-zoom`, etc.) restent sur les composants DS via `className`. Elles peuvent surcharger le style DS : vérifier visuellement.
- Le DS a un en-tête `navigation` avec `overflow-x: auto`. Le fil d'Ariane est donc placé dans le slot `brand`.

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
