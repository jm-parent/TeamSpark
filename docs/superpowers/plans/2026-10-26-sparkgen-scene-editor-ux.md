# SparkGen — Améliorations UX de l'écran d'édition de scène Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rendre l'édition d'une scène dans SparkGen plus claire, plus accessible et moins sujette aux pertes de données.

**Architecture:** La logique pure (état modifié, indice d'aide, garde de changement de scène) va dans un module `web/src/sceneEdit.ts` testé avec `node --test`. Les changements d'interface restent dans `SceneDetails.tsx` et `StoryboardScreen.tsx` (composant `SceneEditor`), avec quelques règles dans `styles.css`. Aucun nouveau package.

**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind CSS 4, tests `node --test` (fichiers `web/src/*.test.ts`), Playwright pour les tests e2e.

## Global Constraints

- Aucune nouvelle dépendance npm.
- Texte d'interface en français, avec les mêmes conventions typographiques que le code existant (apostrophe typographique « ’ » dans les libellés existants, « ' » acceptée dans les nouveaux).
- Contraste texte minimal de 4,5:1 et focus visible au clavier sur tout nouvel élément.
- Respect de `prefers-reduced-motion` pour toute animation ajoutée.
- Commentaires uniquement là où la logique n'est pas évidente.
- Chaque commit inclut le trailer `Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>`.

Commande de tests de référence (depuis `apps/sparkgen`) : `npm test`. Build : `npm run build`.

---

### Task 1: Extraire la logique d'édition dans un module testable

**Files:**
- Create: `apps/sparkgen/web/src/sceneEdit.ts`
- Create: `apps/sparkgen/web/src/sceneEdit.test.ts`
- Modify: `apps/sparkgen/web/src/components/SceneDetails.tsx:55-65` (remplacer le calcul inline de `dirty` par l'import)

**Interfaces:**
- Consumes: type `Scene` depuis `../api.ts` (champs `description`, `duree`, `palette?`)
- Produces:
  - `isSceneDirty(saved: { description: string; duree: number; palette?: string[] }, draft: { description: string; duree: number; palette: string[] }): boolean`
  - `regenerateBlockReason(dirty: boolean, finished: boolean): string | null` — renvoie le message expliquant pourquoi « Régénérer » est indisponible, ou `null` si disponible.

- [ ] **Step 1: Write the failing test**

```ts
// apps/sparkgen/web/src/sceneEdit.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSceneDirty, regenerateBlockReason } from './sceneEdit.ts';

const saved = { description: 'Plan large', duree: 5, palette: ['#111111'] };

test('une scène identique à la version enregistrée n’est pas modifiée', () => {
  assert.equal(isSceneDirty(saved, { description: 'Plan large', duree: 5, palette: ['#111111'] }), false);
});

test('la description est comparée après suppression des espaces de bord', () => {
  assert.equal(isSceneDirty(saved, { description: '  Plan large  ', duree: 5, palette: ['#111111'] }), false);
});

test('une durée, une description ou une couleur modifiée rend la scène modifiée', () => {
  assert.equal(isSceneDirty(saved, { description: 'Autre', duree: 5, palette: ['#111111'] }), true);
  assert.equal(isSceneDirty(saved, { description: 'Plan large', duree: 6, palette: ['#111111'] }), true);
  assert.equal(isSceneDirty(saved, { description: 'Plan large', duree: 5, palette: ['#222222'] }), true);
});

test('une palette absente équivaut à une palette vide', () => {
  assert.equal(isSceneDirty({ description: 'a', duree: 3 }, { description: 'a', duree: 3, palette: [] }), false);
});

test('la raison de blocage de la régénération suit l’état de la scène', () => {
  assert.match(regenerateBlockReason(true, true) ?? '', /Appliquez/);
  assert.match(regenerateBlockReason(false, false) ?? '', /génération/);
  assert.equal(regenerateBlockReason(false, true), null);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run (depuis `apps/sparkgen`): `node --test web/src/sceneEdit.test.ts`
Expected: FAIL, module `./sceneEdit.ts` introuvable.

- [ ] **Step 3: Write minimal implementation**

```ts
// apps/sparkgen/web/src/sceneEdit.ts
export function isSceneDirty(
  saved: { description: string; duree: number; palette?: string[] },
  draft: { description: string; duree: number; palette: string[] },
): boolean {
  const savedPalette = saved.palette ?? [];
  return (
    draft.description.trim() !== saved.description ||
    draft.duree !== saved.duree ||
    draft.palette.length !== savedPalette.length ||
    draft.palette.some((c, i) => c !== savedPalette[i])
  );
}

// Explique pourquoi « Régénérer » est indisponible ; null quand l’action est possible.
export function regenerateBlockReason(dirty: boolean, finished: boolean): string | null {
  if (!finished) return 'Disponible une fois la génération terminée.';
  if (dirty) return 'Appliquez d’abord vos modifications.';
  return null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test web/src/sceneEdit.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Use the helper in SceneDetails**

Remplacer dans `SceneDetails.tsx` le bloc `const savedPalette … dirty = …` par :

```tsx
const dirty = isSceneDirty(scene, { description: description.trim(), duree, palette });
```

Ajouter `import { isSceneDirty, regenerateBlockReason } from '../sceneEdit.ts';` en tête de fichier. Garder `dirty` tel quel pour `canApply` et `canRegenerate`.

- [ ] **Step 6: Verify build and tests**

Run: `npm test` puis `npm run build` (depuis `apps/sparkgen`).
Expected: tous les tests passent, build sans erreur TypeScript.

- [ ] **Step 7: Commit**

```bash
git add apps/sparkgen/web/src/sceneEdit.ts apps/sparkgen/web/src/sceneEdit.test.ts apps/sparkgen/web/src/components/SceneDetails.tsx
git commit -m "refactor: extract scene edit dirty logic into testable module" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 2: Expliquer visiblement pourquoi « Régénérer » est indisponible

Dépend de : Task 1.

**Files:**
- Modify: `apps/sparkgen/web/src/components/SceneDetails.tsx` (bloc `regenerate-row`, lignes ~255-266)
- Modify: `apps/sparkgen/web/src/styles.css` (classe `.regenerate-row` : texte d'aide)

**Interfaces:**
- Consumes: `regenerateBlockReason(dirty, finished)` de `sceneEdit.ts`
- Produces: aucune interface nouvelle

- [ ] **Step 1: Write the failing test**

Le rendu React n'a pas de harnais de test unitaire dans SparkGen ; le comportement est couvert par la logique de Task 1. Ajouter un test e2e dans `apps/sparkgen/e2e/` si le dossier existe (vérifier avec `glob` sur `apps/sparkgen/**/*.spec.ts`). Sinon, passer directement à la vérification manuelle de Step 4.

- [ ] **Step 2: Run check to verify current behaviour**

Ouvrir une scène avec une description modifiée, survoler « Régénérer la maquette ».
Expected (avant correction) : aucun texte visible, seulement un `title` non accessible au clavier.

- [ ] **Step 3: Write minimal implementation**

Dans `SceneDetails.tsx`, remplacer `title={dirty ? …}` par un texte visible relié au bouton :

```tsx
const regenerateReason = regenerateBlockReason(dirty, finished);
// …
<button
  type="button"
  className="secondary"
  disabled={!canRegenerate}
  aria-describedby={regenerateReason ? 'regenerate-reason' : undefined}
  onClick={() => setConfirming(true)}
>
  Régénérer la maquette
</button>
{regenerateReason && (
  <p id="regenerate-reason" className="muted small m-0">{regenerateReason}</p>
)}
```

- [ ] **Step 4: Verify**

Lancer `npm run dev` ; vérifier que le texte apparaît sous le bouton désactivé, qu'il disparaît après « Appliquer », et que le focus clavier atteint le bouton et lit la raison.

- [ ] **Step 5: Commit**

```bash
git add apps/sparkgen/web/src/components/SceneDetails.tsx apps/sparkgen/web/src/styles.css
git commit -m "feat(sparkgen): show visible reason when regenerate is disabled" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 3: Clarifier Appliquer et Régénérer

Dépend de : Task 2.

**Files:**
- Modify: `apps/sparkgen/web/src/components/SceneDetails.tsx` (bloc `apply-row`, lignes ~241-254)

**Interfaces:**
- Consumes: `dirty`, `finished`, `busy` déjà présents dans `SceneDetails`
- Produces: aucune

- [ ] **Step 1: Write the failing test**

Ajouter le cas à `sceneEdit.ts` si on introduit un libellé d'état : `saveStatusLabel(dirty: boolean, finished: boolean): string | null` ; test attendu : `saveStatusLabel(true, true)` contient « non reflétées », `saveStatusLabel(false, true)` vaut `null`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test web/src/sceneEdit.test.ts`
Expected: FAIL, `saveStatusLabel` non exportée.

- [ ] **Step 3: Write minimal implementation**

Ajouter `saveStatusLabel` dans `sceneEdit.ts`. Dans `SceneDetails.tsx`, remplacer le texte actuel sous « Appliquer » par ce libellé, affiché avec `role="status"` :

```tsx
<span role="status" className="muted small">{saveStatusLabel(dirty, finished)}</span>
```

Le libellé attendu est « Modifications enregistrées pas encore reflétées dans la maquette : régénérez-la pour les voir. » lorsque `dirty` est vrai après sauvegarde, ou « Modifications à appliquer » avant sauvegarde.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test` (depuis `apps/sparkgen`). Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/sparkgen/web/src/sceneEdit.ts apps/sparkgen/web/src/sceneEdit.test.ts apps/sparkgen/web/src/components/SceneDetails.tsx
git commit -m "feat(sparkgen): clarify apply versus regenerate status" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 4: Accessibilité du champ description et raccourci Ctrl+Entrée

**Files:**
- Modify: `apps/sparkgen/web/src/components/SceneDetails.tsx` (compteur lignes ~110-120, `textarea` `scene-description`)

**Interfaces:**
- Consumes: `apply`, `canApply` de `SceneDetails`
- Produces: aucune

- [ ] **Step 1: Write the failing test**

Vérification manuelle à l'étape 4 : le compteur doit être lu par le lecteur d'écran avec le champ. Pas de test unitaire possible sans harnais React.

- [ ] **Step 2: Run check to verify current behaviour**

Inspecter le `textarea` : pas d'`aria-describedby`, pas de gestion de `onKeyDown`.

- [ ] **Step 3: Write minimal implementation**

```tsx
<span id="scene-description-count" className="text-xs tabular-nums text-fg-2">
  {description.length} / {DESCRIPTION_MAX}
</span>
// …
<textarea
  id="scene-description"
  aria-describedby="scene-description-count"
  onKeyDown={(e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canApply) apply();
  }}
  // …attributs existants inchangés
/>
```

- [ ] **Step 4: Verify**

`npm run dev`, taper dans la description, appuyer sur Ctrl+Entrée : la sauvegarde part seulement si `canApply` est vrai. Vérifier avec le lecteur d'écran (ou l'arbre d'accessibilité du navigateur) que le compteur est annoncé avec le champ.

- [ ] **Step 5: Commit**

```bash
git add apps/sparkgen/web/src/components/SceneDetails.tsx
git commit -m "feat(sparkgen): link scene description counter and add Ctrl+Enter save" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 5: Afficher les erreurs près de l'action et les annoncer

**Files:**
- Modify: `apps/sparkgen/web/src/components/SceneDetails.tsx` (`error` déplacé sous le bloc Appliquer ; lignes ~300-305 actuellement en bas)

**Interfaces:**
- Consumes: `error` et `setError` existants (fonction `run`)
- Produces: aucune

- [ ] **Step 1: Write the failing test**

Vérification e2e : provoquer un échec de `updateScene` (serveur arrêté ou route interceptée) et vérifier que le message apparaît à côté du bouton Appliquer et reçoit le focus.

- [ ] **Step 2: Run check to verify current behaviour**

Expected (avant correction) : le message `alert` apparaît en bas de la colonne, sans prendre le focus.

- [ ] **Step 3: Write minimal implementation**

Déplacer le bloc `{error && …}` juste après `<div className="apply-row">…</div>`, et ajouter `tabIndex={-1}` avec une ref donnant le focus quand `error` change :

```tsx
const errorRef = useRef<HTMLParagraphElement>(null);
useEffect(() => {
  if (error) errorRef.current?.focus();
}, [error]);
// …
{error && (
  <p ref={errorRef} tabIndex={-1} className="alert" role="alert">{error}</p>
)}
```

Ajouter `useEffect` et `useRef` à l'import React si absents.

- [ ] **Step 4: Verify**

Relancer le scénario d'échec : le message est proche du bouton, le focus y est placé, et la lecture d'écran l'annonce.

- [ ] **Step 5: Commit**

```bash
git add apps/sparkgen/web/src/components/SceneDetails.tsx
git commit -m "feat(sparkgen): show scene edit errors next to actions and move focus" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 6: Garde de modifications non enregistrées au changement de scène

**Files:**
- Modify: `apps/sparkgen/web/src/sceneNavigation.ts` (ajout d'une fonction pure)
- Modify: `apps/sparkgen/web/src/sceneNavigation.test.ts` (tests)
- Modify: `apps/sparkgen/web/src/screens/StoryboardScreen.tsx` (points d'appel de `onSelect` dans `SceneEditor` et `SceneDetails`)

**Interfaces:**
- Consumes: `dirty` remonté depuis `SceneDetails` (nouveau prop `onDirtyChange?: (dirty: boolean) => void`)
- Produces: `confirmSceneSwitch(dirty: boolean): boolean` — renvoie `true` si le changement peut avoir lieu

- [ ] **Step 1: Write the failing test**

```ts
// ajouter à web/src/sceneNavigation.test.ts
import { confirmSceneSwitch } from './sceneNavigation.ts';

test('changer de scène sans modification ne demande pas de confirmation', () => {
  assert.equal(confirmSceneSwitch(false, () => false), true);
});

test('changer de scène avec modifications demande confirmation', () => {
  let asked = 0;
  assert.equal(confirmSceneSwitch(true, () => { asked++; return false; }), false);
  assert.equal(asked, 1);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test web/src/sceneNavigation.test.ts`. Expected: FAIL, `confirmSceneSwitch` non exportée.

- [ ] **Step 3: Write minimal implementation**

```ts
// `ask` est injecté pour pouvoir tester sans fenêtre de confirmation.
export function confirmSceneSwitch(dirty: boolean, ask: () => boolean): boolean {
  return !dirty || ask();
}
```

Dans `StoryboardScreen.tsx`, garder un état `sceneDirty` remonté par `SceneDetails` via `onDirtyChange`, et envelopper `onSelect` :

```tsx
const select = (id: string) => {
  if (id !== selectedId && confirmSceneSwitch(sceneDirty, () => window.confirm('Des modifications ne sont pas enregistrées. Quitter cette scène ?'))) {
    setSceneDirty(false);
    onSelect(id);
  }
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test`. Expected: PASS.

- [ ] **Step 5: Verify manually**

Modifier une description, cliquer sur une autre vignette : la confirmation apparaît, « Annuler » reste sur la scène, « OK » change de scène.

- [ ] **Step 6: Commit**

```bash
git add apps/sparkgen/web/src/sceneNavigation.ts apps/sparkgen/web/src/sceneNavigation.test.ts apps/sparkgen/web/src/components/SceneDetails.tsx apps/sparkgen/web/src/screens/StoryboardScreen.tsx
git commit -m "feat(sparkgen): confirm before leaving scene with unsaved edits" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 7: Modale de régénération accessible (`<dialog>`)

**Files:**
- Modify: `apps/sparkgen/web/src/components/SceneDetails.tsx` (bloc `confirming`, lignes ~268-300)
- Modify: `apps/sparkgen/web/src/styles.css` (règles `.modal-backdrop`, `.modal` si l'élément `<dialog>` les remplace)

**Interfaces:**
- Consumes: `confirming`, `setConfirming`, `regenerate`, `busy`
- Produces: aucune

- [ ] **Step 1: Write the failing test**

Vérification e2e : ouvrir la modale, appuyer sur Tab plusieurs fois, vérifier que le focus reste dans la boîte de dialogue ; Échap la ferme et rend le focus au bouton « Régénérer la maquette ».

- [ ] **Step 2: Run check to verify current behaviour**

Expected (avant correction) : Tab peut sortir de la modale vers l'arrière-plan ; Échap n'est géré que si le focus est à l'intérieur.

- [ ] **Step 3: Write minimal implementation**

Remplacer le `div` modal par `<dialog>` ouvert avec `showModal()` dans un `useEffect` lié à `confirming` ; `onClose` remet `confirming` à `false`. Le `<dialog>` natif gère le focus trap, Échap et le fond inerte.

```tsx
const dialogRef = useRef<HTMLDialogElement>(null);
useEffect(() => {
  const d = dialogRef.current;
  if (!d) return;
  if (confirming && !d.open) d.showModal();
  if (!confirming && d.open) d.close();
}, [confirming]);
// …
<dialog ref={dialogRef} className="modal" aria-labelledby="regenerate-title" onClose={() => setConfirming(false)}>
  {/* contenu existant inchangé, sans le backdrop ni le onKeyDown */}
</dialog>
```

Adapter `.modal-backdrop` / `.modal` dans `styles.css` : le fond est fourni par `::backdrop`.

- [ ] **Step 4: Verify**

Relancer le scénario e2e de Step 1 et vérifier le rendu visuel (centrage, fond, bordures) à 375 px et 1280 px.

- [ ] **Step 5: Commit**

```bash
git add apps/sparkgen/web/src/components/SceneDetails.tsx apps/sparkgen/web/src/styles.css
git commit -m "fix(sparkgen): use native dialog for regenerate confirmation" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 8: Libellés et finitions (section Animation, palette)

**Files:**
- Modify: `apps/sparkgen/web/src/components/SceneDetails.tsx` (section « Animation & effets », lignes ~296-302 ; champ couleur lignes ~196-220)

**Interfaces:**
- Consumes: `scene.animation`, `palette`, `setPalette`
- Produces: aucune

- [ ] **Step 1: Write the failing test**

Pas de logique : vérification visuelle et lecture d'écran uniquement.

- [ ] **Step 2: Run check to verify current behaviour**

Expected : le titre « Animation & effets » suggère un réglage, alors que le contenu est en lecture seule ; la couleur n'est affichée qu'en hexadécimal, sans champ éditable.

- [ ] **Step 3: Write minimal implementation**

- Renommer le titre en « Transition générée par l’IA » (texte en lecture seule, sans bouton).
- Garder le `input type="color"` et ajouter à côté un champ texte `#RRGGBB` éditable ; n'appliquer la valeur que si elle matche `/^#[0-9a-fA-F]{6}$/`.

- [ ] **Step 4: Verify**

Saisir une couleur hex invalide : aucune mise à jour de l'état. Saisir une valeur valide : le sélecteur de couleur suit.

- [ ] **Step 5: Commit**

```bash
git add apps/sparkgen/web/src/components/SceneDetails.tsx
git commit -m "feat(sparkgen): clarify animation section and allow hex color entry" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

---

### Task 9: Validation finale

Dépend de : Tasks 1 à 8.

**Files:** aucun changement attendu.

- [ ] **Step 1: Run unit tests**

Run (depuis `apps/sparkgen`): `npm test`
Expected: tous les tests passent.

- [ ] **Step 2: Run type check and build**

Run: `npm run build`
Expected: `tsc --noEmit` et `vite build` sans erreur.

- [ ] **Step 3: Run e2e tests if present**

Run: `npm run test:e2e` (si des specs couvrent le storyboard). Expected: pas de régression.

- [ ] **Step 4: Visual and accessibility check**

Ouvrir l'écran d'édition, vérifier 375, 768, 1024 et 1440 px, contrastes, focus clavier et `prefers-reduced-motion`, conformément à la checklist du skill `uipro`.

- [ ] **Step 5: Clean up**

Supprimer les éventuels fichiers temporaires créés pendant les vérifications.

---

## Self-Review

- **Couverture du spec :** les 10 pistes de la réponse précédente sont couvertes. Cycle Appliquer/Régénérer : Task 3. Raison de blocage : Task 2. Accessibilité et raccourci : Task 4. Perte silencieuse : Task 6. Proposition d'affinage (piste 5) : **non couverte**, à traiter dans un plan séparé. Erreurs : Task 5. Modale : Task 7. Section animation et palette : Task 8. Durée totale (piste 10) : **non couverte**, à vérifier d'abord si l'information existe déjà dans l'écran.
- **Placeholders :** aucun « TBD » ; les tests de rendu React sont explicitement marqués vérification manuelle ou e2e, car SparkGen n'a pas de harnais de test de composants.
- **Cohérence des types :** `isSceneDirty`, `regenerateBlockReason`, `saveStatusLabel` et `confirmSceneSwitch` sont définis avant leur usage dans les tâches suivantes. `saveStatusLabel` est introduit dans Task 3 et n'est pas utilisé avant.
