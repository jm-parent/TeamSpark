# Visite guidée — sous-projet 3c : la revue de la visite — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Ajouter au parcours « Je vous montre » une étape de revue obligatoire : l'utilisateur renomme ou retire des étapes, masque des valeurs saisies, choisit et floute les captures, relit le document transmis à la génération, puis valide.

**Architecture :** La logique d'édition (étapes, valeurs, sélection de captures, géométrie du flou) est un module TypeScript pur, testé avec `node --test`. Le flou est une pixellisation faite dans le navigateur sur un canvas : l'image envoyée au job est déjà floutée. L'étape `Revue` (`TourReview.tsx`) relit la visite depuis le serveur (`GET /api/tours/:id`, source de vérité qui survit à un rechargement) et ne dépend de l'analyse IA que pour préremplir libellés, interprétation et captures. Elle n'applique rien avant le clic sur « Valider la revue » : ce clic régénère `visite.md` avec `POST /api/tours/:id/markdown`, charge les captures retenues (floutées si besoin) et passe `draft.tourReviewed` à vrai, ce qui débloque « Suivant ». Aucun changement serveur.

**Tech Stack :** React 19, TypeScript 7, Vite 8, `node:test` (Node 24), routes `/api/tours/*` existantes (plans 2 et 3a). Aucune dépendance nouvelle.

Spec : [docs/superpowers/specs/2026-10-09-guided-tour-design.md](../specs/2026-10-09-guided-tour-design.md). Plans précédents (fusionnés dans `main`) : [1](2026-10-09-guided-tour-contract.md), [2](2026-10-09-guided-tour-reception.md), [3a](2026-10-09-guided-tour-analysis.md), [3b](2026-10-09-guided-tour-frontend.md).

## Global Constraints

- Revue obligatoire : « Suivant » reste bloqué sur l'étape `Revue` tant que `draft.tourReviewed` est faux ; toute modification faite après une validation remet `tourReviewed` à faux.
- Rien n'est modifié côté serveur et les corrections ne sont jamais stockées : elles voyagent en index (`labels` par étape d'origine, `removedSteps`, `maskedEvents`) vers `POST /api/tours/:id/markdown`, qui recalcule le document.
- 8 captures retenues au plus (limite de `POST /api/jobs`), légendes de 200 caractères au plus, libellés d'étapes de 200 caractères au plus.
- Le flou est irréversible : pixellisation par blocs de 24 pixels appliquée sur l'image elle-même avant l'envoi ; seules les captures qui ont au moins une zone floutée sont ré-encodées (même format que la source : PNG ou JPEG), les autres partent telles quelles.
- Les valeurs saisies sont affichées en clair dans la revue pour pouvoir être masquées ; elles sont rendues comme texte React, jamais comme HTML.
- Le brouillon ne garde que `tourReviewed` en plus des champs existants : ni le détail des corrections, ni le jeton.
- Les modules testés avec `node --test` ne font aucun accès DOM au chargement, n'importent leurs voisins locaux que par `import type`, et n'utilisent ni `enum` ni `namespace`.
- Textes d'interface en français, avec l'apostrophe courbe `’` dans les libellés.
- Décisions du plan, non écrites dans la spec initiale : pas de réordonnancement des étapes (le journal est chronologique) ; l'aperçu de `visite.md` est en lecture seule, les parties éditables sont le titre, le contexte, l'interprétation, les libellés et les cases à cocher ; les captures sont présentées dans l'ordre du parcours (l'étape Médias permet ensuite de les réordonner) ; les modifications non validées sont perdues quand on quitte l'étape.
- `npm run build -w apps/studio` et `npm test -w apps/studio` doivent rester verts.

## Structure des fichiers

| Fichier | Rôle |
|---|---|
| `apps/studio/web/src/tourFlow.ts` | Types `TourEvent` et `TourStepView` ajoutés |
| `apps/studio/web/src/tourReview.ts` (nouveau) | Logique pure d'édition : étapes, valeurs masquables, sélection de captures, géométrie du flou, requête de document |
| `apps/studio/web/src/tourReview.test.ts` (nouveau) | Tests `node:test` |
| `apps/studio/web/src/blurImage.ts` (nouveau) | `blurImage(file, rects)` : pixellisation sur canvas |
| `apps/studio/web/src/BlurPicker.tsx` (nouveau) | Image avec sélection de zones à flouter au pointeur |
| `apps/studio/web/src/TourReview.tsx` (nouveau) | Étape `Revue` |
| `apps/studio/web/src/tourApi.ts` | Types de `TourView` enrichis, `shotUrl` |
| `apps/studio/web/src/draft.ts` | Champ `tourReviewed` |
| `apps/studio/web/src/TourStep.tsx` | `onAnalysis`, remise à zéro de `tourReviewed` |
| `apps/studio/web/src/NewJob.tsx` | Étape `Revue`, blocage, rendu |
| `apps/studio/web/src/styles.css` | Styles de la revue et du sélecteur de flou |
| `docs/superpowers/specs/2026-10-09-guided-tour-design.md` | Déjà mis à jour : étape `Revue` et ses décisions |

---

### Task 1 : Logique pure de la revue (`tourReview.ts`)

**Files:**
- Modify: `apps/studio/web/src/tourFlow.ts` (deux types ajoutés)
- Create: `apps/studio/web/src/tourReview.ts`
- Create: `apps/studio/web/src/tourReview.test.ts`

**Interfaces:**
- Produces (`tourFlow.ts`) : `type TourEvent = { type: string; value?: string; masked?: boolean; field?: { label: string; kind: string } }` ; `type TourStepView = { title: string; url: string; actions: string[]; actionEvents: number[]; shots: string[]; events: number[] }` (forme de `steps` renvoyée par `GET /api/tours/:id`, plan 3a).
- Produces (`tourReview.ts`) :
  - `MAX_SHOTS = 8`
  - `type Edits = { labels: string[]; removedSteps: number[]; maskedEvents: number[] }`
  - `defaultEdits(steps, analysis?): Edits` : libellé de chaque étape = libellé de l'analyse s'il est non vide, sinon le titre de l'étape.
  - `toggleRemoved(e, step)`, `toggleMasked(e, event)` : ajoutent ou retirent l'index, liste triée ; `setLabel(e, step, label)`. Toutes retournent un nouvel objet.
  - `type Maskable = { event: number; label: string; value: string }` ; `maskableInputs(step, events): Maskable[]` : saisies non masquées et non vides de l'étape.
  - `type ReviewMeta = { title: string; context: string; interpretation: string }` ; `reviewRequest(e, meta)` : corps de `POST /api/tours/:id/markdown`.
  - `type Rect = { x: number; y: number; w: number; h: number }` (fractions de l'image, de 0 à 1) ; `type ShotEdit = { id: string; checked: boolean; caption: string; blurs: Rect[] }`.
  - `initialShots(ids, analysis?): ShotEdit[]` (ordre du parcours ; cochées = propositions connues de l'analyse, ou les 8 premières à défaut), `toggleShot(shots, id)` (jamais plus de 8 cochées), `setCaption`, `addBlur(shots, id, rect)`, `removeBlur(shots, id, index)`, `selected(shots)`.
  - `dragToRect(from, to, box): Rect | undefined` : points en pixels dans une boîte `{ width, height }` ; rectangle normalisé et borné à l'image ; `undefined` si la boîte est vide ou si la zone fait moins de 2 % de large ou de haut.

- [ ] **Step 1 : écrire les tests qui échouent**

```ts
// apps/studio/web/src/tourReview.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_SHOTS,
  addBlur,
  defaultEdits,
  dragToRect,
  initialShots,
  maskableInputs,
  removeBlur,
  reviewRequest,
  selected,
  setCaption,
  setLabel,
  toggleMasked,
  toggleRemoved,
  toggleShot,
} from './tourReview.ts';

const steps = [
  { title: 'Connexion', url: 'https://a.example.com/login', actions: ['saisie dans « Email » : demo@example.com', 'saisie dans « Mot de passe » (valeur masquée)', 'clic sur « Se connecter »'], actionEvents: [1, 2, 3], shots: [], events: [0, 1, 2, 3] },
  { title: 'Tableau de bord', url: 'https://a.example.com/dashboard', actions: ['clic sur « Nouveau rapport »'], actionEvents: [5], shots: ['s04'], events: [4, 5] },
];
const events = [
  { type: 'navigate' },
  { type: 'input', value: 'demo@example.com', field: { label: 'Email', kind: 'email' } },
  { type: 'input', masked: true, field: { label: 'Mot de passe', kind: 'password' } },
  { type: 'click' },
  { type: 'navigate' },
  { type: 'click' },
];
const analysis = {
  description: '',
  audience: '',
  useCase: '',
  features: '',
  stepLabels: ['Se connecter', ''],
  interpretation: 'Un outil.',
  shots: [{ id: 's09', caption: 'Rapport', reason: '' }, { id: 'zzz', caption: 'inconnue', reason: '' }],
  sequences: [],
};

test('defaultEdits : libellé de l\'analyse, sinon titre de l\'étape', () => {
  assert.deepEqual(defaultEdits(steps, analysis), { labels: ['Se connecter', 'Tableau de bord'], removedSteps: [], maskedEvents: [] });
  assert.deepEqual(defaultEdits(steps).labels, ['Connexion', 'Tableau de bord']);
});

test('toggleRemoved, toggleMasked et setLabel : listes triées, sans modifier l\'entrée', () => {
  const base = defaultEdits(steps);
  const a = toggleRemoved(toggleRemoved(base, 1), 0);
  assert.deepEqual(a.removedSteps, [0, 1]);
  assert.deepEqual(toggleRemoved(a, 1).removedSteps, [0]);
  assert.deepEqual(base.removedSteps, []);
  assert.deepEqual(toggleMasked(toggleMasked(base, 6), 1).maskedEvents, [1, 6]);
  assert.deepEqual(toggleMasked(toggleMasked(base, 1), 1).maskedEvents, []);
  assert.deepEqual(setLabel(base, 1, 'Résultat').labels, ['Connexion', 'Résultat']);
  assert.deepEqual(base.labels, ['Connexion', 'Tableau de bord']);
});

test('maskableInputs : saisies non masquées et non vides, avec leur index d\'événement', () => {
  assert.deepEqual(maskableInputs(steps[0], events), [{ event: 1, label: 'Email', value: 'demo@example.com' }]);
  assert.deepEqual(maskableInputs(steps[1], events), []);
});

test('reviewRequest : corps attendu par POST /api/tours/:id/markdown', () => {
  const edits = { labels: ['A', 'B'], removedSteps: [1], maskedEvents: [1] };
  assert.deepEqual(reviewRequest(edits, { title: 'T', context: 'C', interpretation: 'I' }), {
    title: 'T',
    context: 'C',
    interpretation: 'I',
    labels: ['A', 'B'],
    removedSteps: [1],
    maskedEvents: [1],
  });
});

test('initialShots : propositions connues de l\'analyse, sinon les 8 premières, dans l\'ordre du parcours', () => {
  assert.deepEqual(initialShots(['s04', 's09'], analysis), [
    { id: 's04', checked: false, caption: '', blurs: [] },
    { id: 's09', checked: true, caption: 'Rapport', blurs: [] },
  ]);
  const ids = Array.from({ length: 10 }, (_, i) => `c${i}`);
  const byDefault = initialShots(ids);
  assert.equal(byDefault.filter((s) => s.checked).length, MAX_SHOTS);
  assert.deepEqual(byDefault.slice(0, 8).every((s) => s.checked), true);
  assert.equal(initialShots(['a'], { ...analysis, shots: [{ id: 'zzz', caption: 'x', reason: '' }] })[0].checked, true);
});

test('toggleShot : jamais plus de 8 captures cochées', () => {
  const all = initialShots(Array.from({ length: 10 }, (_, i) => `c${i}`));
  assert.equal(toggleShot(all, 'c8').filter((s) => s.checked).length, MAX_SHOTS);
  assert.equal(toggleShot(all, 'c8').find((s) => s.id === 'c8')?.checked, false);
  const fewer = toggleShot(all, 'c0');
  assert.equal(fewer.find((s) => s.id === 'c0')?.checked, false);
  assert.equal(toggleShot(fewer, 'c8').find((s) => s.id === 'c8')?.checked, true);
});

test('légende, flous et sélection : modifications ciblées sur une capture', () => {
  const base = initialShots(['a', 'b']);
  const rect = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
  const edited = addBlur(addBlur(setCaption(base, 'b', 'Résultat'), 'b', rect), 'b', { ...rect, x: 0.5 });
  assert.equal(edited[1].caption, 'Résultat');
  assert.equal(edited[1].blurs.length, 2);
  assert.deepEqual(removeBlur(edited, 'b', 0)[1].blurs, [{ ...rect, x: 0.5 }]);
  assert.deepEqual(edited[0], base[0]);
  assert.deepEqual(selected(toggleShot(base, 'a')).map((s) => s.id), ['b']);
});

test('dragToRect : normalise, borne à l\'image et ignore les zones trop petites', () => {
  const box = { width: 200, height: 100 };
  assert.deepEqual(dragToRect({ x: 100, y: 25 }, { x: 50, y: 75 }, box), { x: 0.25, y: 0.25, w: 0.25, h: 0.5 });
  assert.deepEqual(dragToRect({ x: -50, y: -10 }, { x: 300, y: 200 }, box), { x: 0, y: 0, w: 1, h: 1 });
  assert.equal(dragToRect({ x: 10, y: 10 }, { x: 12, y: 80 }, box), undefined);
  assert.equal(dragToRect({ x: 10, y: 10 }, { x: 80, y: 11 }, box), undefined);
  assert.equal(dragToRect({ x: 0, y: 0 }, { x: 10, y: 10 }, { width: 0, height: 0 }), undefined);
});
```

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run: `node --test web/src/tourReview.test.ts` depuis `apps/studio`
Expected: FAIL avec `Cannot find module './tourReview.ts'`.

- [ ] **Step 3 : écrire l'implémentation**

Ajouter à la fin de `apps/studio/web/src/tourFlow.ts` :

```ts
// Formes renvoyées par GET /api/tours/:id (plans 2 et 3a).
export type TourEvent = { type: string; value?: string; masked?: boolean; field?: { label: string; kind: string } };
export type TourStepView = { title: string; url: string; actions: string[]; actionEvents: number[]; shots: string[]; events: number[] };
```

```ts
// apps/studio/web/src/tourReview.ts
import type { TourAnalysis, TourEvent, TourStepView } from './tourFlow';

export const MAX_SHOTS = 8;

export type Edits = { labels: string[]; removedSteps: number[]; maskedEvents: number[] };
export type Maskable = { event: number; label: string; value: string };
export type ReviewMeta = { title: string; context: string; interpretation: string };
export type Rect = { x: number; y: number; w: number; h: number };
export type ShotEdit = { id: string; checked: boolean; caption: string; blurs: Rect[] };

export const defaultEdits = (steps: TourStepView[], analysis?: TourAnalysis): Edits => ({
  labels: steps.map((s, i) => analysis?.stepLabels[i] || s.title),
  removedSteps: [],
  maskedEvents: [],
});

const toggle = (list: number[], n: number) => (list.includes(n) ? list.filter((x) => x !== n) : [...list, n].sort((a, b) => a - b));

export const toggleRemoved = (e: Edits, step: number): Edits => ({ ...e, removedSteps: toggle(e.removedSteps, step) });
export const toggleMasked = (e: Edits, event: number): Edits => ({ ...e, maskedEvents: toggle(e.maskedEvents, event) });
export const setLabel = (e: Edits, step: number, label: string): Edits => ({ ...e, labels: e.labels.map((l, i) => (i === step ? label : l)) });

// Seules les saisies conservées (ni déjà masquées, ni vides) peuvent être masquées à la revue.
export function maskableInputs(step: TourStepView, events: TourEvent[]): Maskable[] {
  return step.actionEvents.flatMap((i) => {
    const e = events[i];
    return e?.type === 'input' && !e.masked && e.value ? [{ event: i, label: e.field?.label ?? '', value: e.value }] : [];
  });
}

export const reviewRequest = (e: Edits, meta: ReviewMeta) => ({ ...meta, labels: e.labels, removedSteps: e.removedSteps, maskedEvents: e.maskedEvents });

// Captures dans l'ordre du parcours : les propositions connues de l'analyse, ou à défaut les 8 premières.
export function initialShots(ids: string[], analysis?: TourAnalysis): ShotEdit[] {
  const proposed = new Map((analysis?.shots ?? []).filter((s) => ids.includes(s.id)).slice(0, MAX_SHOTS).map((s) => [s.id, s.caption]));
  const byDefault = proposed.size === 0;
  return ids.map((id, i) => ({ id, checked: byDefault ? i < MAX_SHOTS : proposed.has(id), caption: proposed.get(id) ?? '', blurs: [] }));
}

export function toggleShot(shots: ShotEdit[], id: string): ShotEdit[] {
  const count = shots.filter((s) => s.checked).length;
  return shots.map((s) => (s.id === id ? { ...s, checked: s.checked ? false : count < MAX_SHOTS } : s));
}

const patch = (shots: ShotEdit[], id: string, change: (s: ShotEdit) => ShotEdit) => shots.map((s) => (s.id === id ? change(s) : s));

export const setCaption = (shots: ShotEdit[], id: string, caption: string) => patch(shots, id, (s) => ({ ...s, caption }));
export const addBlur = (shots: ShotEdit[], id: string, rect: Rect) => patch(shots, id, (s) => ({ ...s, blurs: [...s.blurs, rect] }));
export const removeBlur = (shots: ShotEdit[], id: string, index: number) => patch(shots, id, (s) => ({ ...s, blurs: s.blurs.filter((_, i) => i !== index) }));
export const selected = (shots: ShotEdit[]) => shots.filter((s) => s.checked);

const MIN_BLUR = 0.02;

// Deux points en pixels dans la boîte affichée de l'image → zone normalisée (fractions de l'image).
export function dragToRect(from: { x: number; y: number }, to: { x: number; y: number }, box: { width: number; height: number }): Rect | undefined {
  if (!box.width || !box.height) return undefined;
  const unit = (v: number) => Math.min(1, Math.max(0, v));
  const x1 = unit(Math.min(from.x, to.x) / box.width);
  const x2 = unit(Math.max(from.x, to.x) / box.width);
  const y1 = unit(Math.min(from.y, to.y) / box.height);
  const y2 = unit(Math.max(from.y, to.y) / box.height);
  const rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  return rect.w < MIN_BLUR || rect.h < MIN_BLUR ? undefined : rect;
}
```

- [ ] **Step 4 : lancer les tests et la compilation**

Run: `node --test web/src/tourReview.test.ts` depuis `apps/studio`
Expected: PASS (8 tests).

Run: `npm test -w apps/studio` depuis la racine
Expected: PASS (suite complète).

Run: `npm run build -w apps/studio`
Expected: `tsc --noEmit` sans erreur, build Vite réussi.

- [ ] **Step 5 : commit**

```bash
git add apps/studio/web/src/tourFlow.ts apps/studio/web/src/tourReview.ts apps/studio/web/src/tourReview.test.ts
git commit -m "feat(studio): logique pure de la revue de visite guidée"
```

---

### Task 2 : Flou et sélecteur de zones (`blurImage.ts`, `BlurPicker.tsx`, styles)

**Files:**
- Create: `apps/studio/web/src/blurImage.ts`
- Create: `apps/studio/web/src/BlurPicker.tsx`
- Modify: `apps/studio/web/src/styles.css` (bloc ajouté en fin de fichier)

**Interfaces:**
- Consumes: `Rect` et `dragToRect` de `tourReview.ts` (Task 1).
- Produces:
  - `blurImage(file: File, rects: Rect[]): Promise<File>` : retourne `file` tel quel si `rects` est vide ; sinon une nouvelle image (même nom, même format, PNG ou JPEG) dont chaque zone est pixellisée en blocs de 24 pixels.
  - `BlurPicker` (composant, export par défaut) : props `{ src: string; blurs: Rect[]; onAdd: (r: Rect) => void; onRemove: (index: number) => void }` ; un glisser au pointeur sur l'image ajoute une zone, chaque zone a un bouton pour la retirer.

- [ ] **Step 1 : écrire `blurImage.ts` et `BlurPicker.tsx`**

```ts
// apps/studio/web/src/blurImage.ts
import type { Rect } from './tourReview';

const BLOCK = 24;

// Pixellisation : irréversible, et indépendante de ctx.filter (absent de Safari).
export async function blurImage(file: File, rects: Rect[]): Promise<File> {
  if (!rects.length) return file;
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('Canvas indisponible.');
    g.drawImage(bitmap, 0, 0);
    g.imageSmoothingEnabled = false;
    for (const r of rects) {
      const x = Math.floor(r.x * bitmap.width);
      const y = Math.floor(r.y * bitmap.height);
      const w = Math.max(1, Math.ceil(r.w * bitmap.width));
      const h = Math.max(1, Math.ceil(r.h * bitmap.height));
      const small = document.createElement('canvas');
      small.width = Math.max(1, Math.round(w / BLOCK));
      small.height = Math.max(1, Math.round(h / BLOCK));
      small.getContext('2d')!.drawImage(bitmap, x, y, w, h, 0, 0, small.width, small.height);
      g.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
    }
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export de la capture impossible.'))), type, 0.92),
    );
    return new File([blob], file.name, { type });
  } finally {
    bitmap.close();
  }
}
```

```tsx
// apps/studio/web/src/BlurPicker.tsx
import { useRef, useState, type PointerEvent } from 'react';
import { dragToRect, type Rect } from './tourReview';

type Point = { x: number; y: number };
type Props = { src: string; blurs: Rect[]; onAdd: (r: Rect) => void; onRemove: (index: number) => void };

const pct = (r: Rect) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });

export default function BlurPicker({ src, blurs, onAdd, onRemove }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: Point; to: Point }>();

  const point = (e: PointerEvent): Point => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const size = () => {
    const r = box.current!.getBoundingClientRect();
    return { width: r.width, height: r.height };
  };
  const live = drag && dragToRect(drag.from, drag.to, size());

  return (
    <div
      ref={box}
      className="blur-picker"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = point(e);
        setDrag({ from: p, to: p });
      }}
      onPointerMove={(e) => drag && setDrag({ from: drag.from, to: point(e) })}
      onPointerUp={() => {
        const r = drag && dragToRect(drag.from, drag.to, size());
        setDrag(undefined);
        if (r) onAdd(r);
      }}
      onPointerCancel={() => setDrag(undefined)}
    >
      <img src={src} alt="" draggable={false} />
      {blurs.map((r, i) => (
        <span key={i} className="blur-box" style={pct(r)}>
          <button type="button" aria-label="Retirer cette zone floutée" onPointerDown={(e) => e.stopPropagation()} onClick={() => onRemove(i)}>✕</button>
        </span>
      ))}
      {live && <span className="blur-box live" style={pct(live)} />}
    </div>
  );
}
```

Ajouter à la fin de `apps/studio/web/src/styles.css` :

```css
/* Revue de la visite guidée */
.blur-picker {
  position: relative;
  display: inline-block;
  max-width: 100%;
  touch-action: none;
  cursor: crosshair;
  user-select: none;
}
.blur-picker img {
  display: block;
  max-width: 100%;
  border-radius: 4px;
}
.blur-box {
  position: absolute;
  background: rgb(0 0 56 / 0.6);
  border: 2px solid #ffc33c;
}
.blur-box.live {
  background: rgb(255 195 60 / 0.25);
  border-style: dashed;
  pointer-events: none;
}
.blur-box button {
  position: absolute;
  top: -11px;
  right: -11px;
  width: 22px;
  height: 22px;
  padding: 0;
  line-height: 1;
  cursor: pointer;
  color: #000038;
  background: #ffc33c;
  border: 0;
  border-radius: 50%;
}
.review-steps,
.review-shots {
  display: grid;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
.review-steps li,
.review-shots li {
  display: grid;
  gap: 0.4rem;
  padding: 0.75rem;
  background: var(--tint);
  border: 1px solid var(--line);
  border-radius: 8px;
}
.review-steps li.removed {
  opacity: 0.55;
}
.review-step-head {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.5rem;
  align-items: center;
}
.review-shots {
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
}
.review-shots li:not(.on) img {
  max-width: 100%;
  border-radius: 4px;
  opacity: 0.6;
}
.review-preview {
  max-height: 22rem;
  overflow: auto;
  white-space: pre-wrap;
}
```

- [ ] **Step 2 : vérifier la compilation**

Run: `npm run build -w apps/studio`
Expected: `tsc --noEmit` sans erreur (les composants ne sont pas encore utilisés), build Vite réussi.

Run: `npm test -w apps/studio`
Expected: PASS.

- [ ] **Step 3 : commit**

```bash
git add apps/studio/web/src/blurImage.ts apps/studio/web/src/BlurPicker.tsx apps/studio/web/src/styles.css
git commit -m "feat(studio): flou de zones et sélecteur pour la revue de visite"
```

---

### Task 3 : Étape de revue (`TourReview.tsx`, types de `TourView`)

**Files:**
- Create: `apps/studio/web/src/TourReview.tsx`
- Modify: `apps/studio/web/src/tourApi.ts` (types de `TourView`, `shotUrl`)
- Modify: `apps/studio/web/src/draft.ts` (champ `tourReviewed`, lu et écrit par `TourReview`)

**Interfaces:**
- Consumes: `tourReview.ts` (Task 1), `blurImage.ts` et `BlurPicker.tsx` (Task 2), `getTour`, `fetchTourMarkdown`, `fetchTourShot` (plan 3b).
- Produces:
  - `tourApi.ts` : `TourView.tour` devient `{ events: TourEvent[]; shots: { id: string; ext: 'png' | 'jpg' }[] }` et `TourView.steps` devient `TourStepView[]` ; `shotUrl(id, shotId): string` (URL de la capture pour une balise `<img>`).
  - `draft.ts` : `Draft` gagne `tourReviewed: boolean` (`false` dans `EMPTY`).
  - `TourReview` (export par défaut), props `{ draft, update, analysis?: TourAnalysis, onShots(items: { file: File; caption: string }[]): void }`. Au montage il lit la visite avec `GET /api/tours/:id` (`draft.tourId`) ; « Valider la revue » régénère le document (`update({ repoContext, tourReviewed: true })`) et appelle `onShots` avec les captures retenues, floutées si besoin.

- [ ] **Step 1 : types, URL de capture et champ de brouillon**

Dans `tourApi.ts` :
- remplacer `import type { TourAnalysis } from './tourFlow';` par `import type { TourAnalysis, TourEvent, TourStepView } from './tourFlow';` ;
- dans le type `TourView`, remplacer les lignes `tour?: { shots: { id: string; ext: 'png' | 'jpg' }[] };` et `steps?: { title: string }[];` par :

```ts
  tour?: { events: TourEvent[]; shots: { id: string; ext: 'png' | 'jpg' }[] };
  steps?: TourStepView[];
```

- ajouter à la fin du fichier :

```ts
export const shotUrl = (id: string, shotId: string) => `/api/tours/${id}/shots/${shotId}`;
```

Dans `draft.ts`, ajouter `tourReviewed: boolean;` dans le type `Draft` (après `tourDone: boolean;`) et `tourReviewed: false,` dans `EMPTY` (après `tourDone: false,`).

- [ ] **Step 2 : écrire le composant**

```tsx
// apps/studio/web/src/TourReview.tsx
import { useEffect, useState } from 'react';
import BlurPicker from './BlurPicker';
import { blurImage } from './blurImage';
import type { Draft } from './draft';
import { fetchTourMarkdown, fetchTourShot, getTour, shotUrl, type TourView } from './tourApi';
import { hostOf, type TourAnalysis } from './tourFlow';
import {
  MAX_SHOTS,
  addBlur,
  defaultEdits,
  initialShots,
  maskableInputs,
  removeBlur,
  reviewRequest,
  selected,
  setCaption,
  setLabel,
  toggleMasked,
  toggleRemoved,
  toggleShot,
  type Edits,
  type ReviewMeta,
  type ShotEdit,
} from './tourReview';

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  analysis?: TourAnalysis;
  onShots: (items: { file: File; caption: string }[]) => void;
};

// Monté seulement pendant l'étape : les modifications non validées sont perdues en la quittant ; la validation applique tout d'un coup.
export default function TourReview({ draft, update, analysis, onShots }: Props) {
  const [view, setView] = useState<TourView>();
  const [edits, setEdits] = useState<Edits>();
  const [meta, setMeta] = useState<ReviewMeta>({ title: '', context: '', interpretation: '' });
  const [shots, setShots] = useState<ShotEdit[]>();
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [validating, setValidating] = useState(false);

  useEffect(() => {
    if (!draft.tourId) {
      setError('Aucune visite à relire : revenez à l’étape précédente.');
      return;
    }
    const ctl = new AbortController();
    getTour(draft.tourId, ctl.signal)
      .then((v) => {
        if (!v.steps || !v.tour) throw new Error('La visite n’a pas encore été reçue.');
        setView(v);
        setEdits(defaultEdits(v.steps, analysis));
        setMeta({ title: draft.fields.title || hostOf(v.target), context: analysis?.description ?? '', interpretation: analysis?.interpretation ?? '' });
        setShots(initialShots(v.tour.shots.map((s) => s.id), analysis));
      })
      .catch((err: Error) => {
        if (!ctl.signal.aborted) setError(err.message);
      });
    return () => ctl.abort();
  }, [draft.tourId]);

  useEffect(() => {
    if (!view || !edits) return;
    let live = true;
    const timer = setTimeout(() => {
      fetchTourMarkdown(view.id, reviewRequest(edits, meta)).then(
        (md) => live && setPreview(md),
        () => {},
      );
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [view, edits, meta]);

  // Toute modification après une validation oblige à valider de nouveau.
  const touch = () => {
    if (draft.tourReviewed) update({ tourReviewed: false });
  };
  const editSteps = (fn: (e: Edits) => Edits) => (touch(), setEdits((e) => e && fn(e)));
  const editShots = (fn: (s: ShotEdit[]) => ShotEdit[]) => (touch(), setShots((s) => s && fn(s)));
  const editMeta = (change: Partial<ReviewMeta>) => (touch(), setMeta((m) => ({ ...m, ...change })));

  async function validate() {
    if (!view || !edits || !shots) return;
    setValidating(true);
    setError('');
    try {
      const markdown = await fetchTourMarkdown(view.id, reviewRequest(edits, meta));
      const files = await Promise.all(
        selected(shots).map(async (s) => ({ file: await blurImage(await fetchTourShot(view.id, s.id), s.blurs), caption: s.caption })),
      );
      update({ repoContext: markdown, tourReviewed: true });
      onShots(files);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setValidating(false);
    }
  }

  if (!view || !edits || !shots) {
    return (
      <section className="panel">
        <h2>Revue de la visite</h2>
        {error ? <p className="error" role="alert">{error}</p> : <p className="hint" role="status">Chargement de la visite…</p>}
      </section>
    );
  }

  const steps = view.steps ?? [];
  const events = view.tour?.events ?? [];
  const count = selected(shots).length;

  return (
    <section className="panel">
      <h2>Revue de la visite</h2>
      <p className="hint">
        Relisez ce qui sera transmis à la génération : renommez ou retirez des étapes, masquez des valeurs saisies, choisissez et floutez les captures.
      </p>

      <label>
        Titre du document
        <input value={meta.title} maxLength={200} onChange={(e) => editMeta({ title: e.target.value })} />
      </label>
      <label>
        Contexte
        <textarea rows={2} value={meta.context} maxLength={2000} onChange={(e) => editMeta({ context: e.target.value })} />
      </label>
      <label>
        Interprétation <small>(rédigée par l’IA, modifiable)</small>
        <textarea rows={3} value={meta.interpretation} maxLength={4000} onChange={(e) => editMeta({ interpretation: e.target.value })} />
      </label>

      <h3>Étapes observées</h3>
      <ol className="review-steps">
        {steps.map((s, i) => {
          const removed = edits.removedSteps.includes(i);
          return (
            <li key={i} className={removed ? 'removed' : ''}>
              <div className="review-step-head">
                <input
                  value={edits.labels[i] ?? ''}
                  disabled={removed}
                  maxLength={200}
                  aria-label={`Libellé de l’étape ${i + 1}`}
                  onChange={(e) => editSteps((x) => setLabel(x, i, e.target.value))}
                />
                <button type="button" className="link" onClick={() => editSteps((x) => toggleRemoved(x, i))}>
                  {removed ? 'Rétablir' : 'Retirer'}
                </button>
              </div>
              <small>{s.url}</small>
              {!removed &&
                maskableInputs(s, events).map((m) => (
                  <label key={m.event} className="check">
                    <input type="checkbox" checked={edits.maskedEvents.includes(m.event)} onChange={() => editSteps((x) => toggleMasked(x, m.event))} />
                    Masquer « {m.label} » : {m.value}
                  </label>
                ))}
            </li>
          );
        })}
      </ol>

      <h3>Captures ({count}/{MAX_SHOTS} retenues)</h3>
      <ul className="review-shots">
        {shots.map((s) => (
          <li key={s.id} className={s.checked ? 'on' : ''}>
            <label className="check">
              <input type="checkbox" checked={s.checked} disabled={!s.checked && count >= MAX_SHOTS} onChange={() => editShots((x) => toggleShot(x, s.id))} />
              Capture {s.id}
            </label>
            {s.checked ? (
              <>
                <BlurPicker
                  src={shotUrl(view.id, s.id)}
                  blurs={s.blurs}
                  onAdd={(r) => editShots((x) => addBlur(x, s.id, r))}
                  onRemove={(i) => editShots((x) => removeBlur(x, s.id, i))}
                />
                <small className="hint">Glissez sur l’image pour flouter une zone.</small>
                <input
                  value={s.caption}
                  maxLength={200}
                  placeholder="Légende (optionnelle)"
                  aria-label={`Légende de la capture ${s.id}`}
                  onChange={(e) => editShots((x) => setCaption(x, s.id, e.target.value))}
                />
              </>
            ) : (
              <img loading="lazy" src={shotUrl(view.id, s.id)} alt="" />
            )}
          </li>
        ))}
      </ul>

      <details>
        <summary>Document transmis à la génération</summary>
        <pre className="review-preview">{preview || 'Aperçu en cours de calcul…'}</pre>
      </details>

      <button type="button" className="btn" disabled={validating} onClick={validate}>
        {validating ? 'Validation…' : draft.tourReviewed ? 'Revue validée : revalider' : 'Valider la revue'}
      </button>
      {draft.tourReviewed && !validating && <p className="hint" role="status">Revue validée : vous pouvez passer à l’étape suivante.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
```

- [ ] **Step 3 : vérifier la compilation**

Run: `npm run build -w apps/studio`
Expected: `tsc --noEmit` sans erreur (le composant n'est pas encore utilisé), build Vite réussi.

Run: `npm test -w apps/studio`
Expected: PASS.

- [ ] **Step 4 : commit**

```bash
git add apps/studio/web/src/TourReview.tsx apps/studio/web/src/tourApi.ts apps/studio/web/src/draft.ts
git commit -m "feat(studio): étape de revue de la visite guidée"
```

---

### Task 4 : Branchement dans le parcours (`TourStep.tsx`, `NewJob.tsx`)

**Files:**
- Modify: `apps/studio/web/src/TourStep.tsx`
- Modify: `apps/studio/web/src/NewJob.tsx`

**Interfaces:**
- Consumes: `TourReview` et `draft.tourReviewed` (Task 3).
- Produces: étape `Revue` entre `Visite` et `Essentiel` ; `TourStep` gagne la prop `onAnalysis(analysis: TourAnalysis | undefined): void` ; une nouvelle visite, un abandon ou une analyse terminée remettent `tourReviewed` à faux ; « Suivant » est bloqué sur `Revue` tant que la revue n'est pas validée, et l'envoi final y ramène l'utilisateur si besoin.

- [ ] **Step 1 : `TourStep.tsx`**

Relire le fichier avant d'éditer, puis :
1. Dans le type `Props`, ajouter `onAnalysis: (analysis: TourAnalysis | undefined) => void;` et ajouter `onAnalysis` à la destructuration des props de `TourStep`.
2. Dans `start()`, remplacer `update({ tourDone: false, tourId: '' });` par :

```tsx
    update({ tourDone: false, tourReviewed: false, tourId: '' });
    onAnalysis(undefined);
```

3. Dans le chemin de succès, remplacer `update({ repoContext: markdown, tourDone: true, tourStepCount: view.steps?.length ?? 0, ...(board && { focus: board }) });` par `update({ repoContext: markdown, tourDone: true, tourReviewed: false, tourStepCount: view.steps?.length ?? 0, ...(board && { focus: board }) });` et ajouter `onAnalysis(analysis);` juste après `setResult(analysis);`.
4. Dans le repli après échec d'analyse, remplacer `update({ repoContext: view.markdown ?? '', tourDone: true, tourStepCount: view.steps?.length ?? 0 });` par `update({ repoContext: view.markdown ?? '', tourDone: true, tourReviewed: false, tourStepCount: view.steps?.length ?? 0 });`.
5. Dans `abandon()`, remplacer `update({ tourId: '', tourDone: false });` par :

```tsx
    update({ tourId: '', tourDone: false, tourReviewed: false });
    onAnalysis(undefined);
```

- [ ] **Step 2 : `NewJob.tsx`**

Relire le fichier avant d'éditer, puis :
1. Ajouter aux imports : `import TourReview from './TourReview';` et `import type { TourAnalysis } from './tourFlow';`.
2. Après `const TOUR_STEP …`, ajouter `const REVIEW_STEP: StepDef = { id: 'review', label: 'Revue' };` et dans `stepsFor`, remplacer `[TOUR_STEP, ...ALL_STEPS.slice(1)]` par `[TOUR_STEP, REVIEW_STEP, ...ALL_STEPS.slice(1)]`.
3. Dans le composant, après les autres `useState`, ajouter :

```tsx
  const [tourAnalysis, setTourAnalysis] = useState<TourAnalysis>();
```

4. Dans `problem`, ajouter après la ligne du parcours `tour` :

```tsx
    if (id === 'review' && !draft.tourReviewed) return 'Validez la revue de la visite pour continuer.';
```

5. Dans le bloc `{kind === 'tour' && ( <TourStep … /> )}`, ajouter la prop `onAnalysis={setTourAnalysis}`, puis ajouter juste après ce bloc :

```tsx
      {kind === 'tour' && step.id === 'review' && <TourReview draft={draft} update={update} analysis={tourAnalysis} onShots={replaceShots} />}
```

- [ ] **Step 3 : vérifier la compilation et les tests**

Run: `npm run build -w apps/studio`
Expected: `tsc --noEmit` sans erreur, build Vite réussi.

Run: `npm test -w apps/studio`
Expected: PASS.

- [ ] **Step 4 : vérification manuelle (à faire par une personne, hors agent)**

La connexion GitHub est nécessaire pour atteindre l'application ; l'agent ne peut pas l'exécuter. Avec un fichier `.env` valide dans `apps/studio`, lancer `npm run studio:dev` et vérifier :
1. Le parcours « ShowFlow » affiche six étapes : Visite, Revue, Essentiel, Médias, Style & durée, Récapitulatif.
2. Après « Simuler une visite (développement) » et l'analyse, le bouton « Suivant » mène à « Revue » ; « Suivant » y est bloqué avec le message « Validez la revue de la visite pour continuer. » tant que la revue n'est pas validée.
3. Renommer une étape, la retirer, cocher « Masquer » sur la valeur `Ventes T3` : l'aperçu « Document transmis à la génération » change au bout d'une demi-seconde (étape retirée absente, saisie marquée « valeur masquée »).
4. Sur une capture retenue, glisser un rectangle sur l'image : une zone sombre avec une croix apparaît ; la croix la retire.
5. « Valider la revue » active « Suivant » ; dans « Médias », les captures retenues sont présentes, celles floutées montrent des blocs pixellisés à l'emplacement choisi, avec les légendes saisies.
6. Modifier un libellé après validation fait réapparaître le blocage, jusqu'à une nouvelle validation.
7. Recharger la page pendant la revue : l'étape se recharge depuis le serveur (libellés par défaut sans les propositions de l'IA).

- [ ] **Step 5 : commit**

```bash
git add apps/studio/web/src/TourStep.tsx apps/studio/web/src/NewJob.tsx
git commit -m "feat(studio): revue obligatoire dans le parcours Je vous montre"
```

---

## Auto-revue

- **Couverture de la spec (revue du sous-projet 3)** : étapes éditables (renommer, retirer) et valeurs masquables (Tasks 1 et 3), miniatures cochables avec légende (Tasks 1 et 3), floutage appliqué avant l'envoi du job (Tasks 2 et 3), aperçu de `visite.md` (Task 3), revue obligatoire (Task 4), suppression de la session après l'envoi du job (déjà faite en 3b).
- **Écarts assumés avec la spec** : pas de réordonnancement des étapes ; aperçu en lecture seule, les champs éditables étant le titre, le contexte, l'interprétation et les libellés ; la spec est mise à jour dans le même commit que ce plan.
- **Cohérence des signatures** : `reviewRequest` produit exactement les champs lus par `POST /api/tours/:id/markdown` (`title`, `context`, `interpretation`, `labels`, `removedSteps`, `maskedEvents`) ; `maskableInputs` s'appuie sur `actionEvents`, exposé par `groupSteps` depuis le plan 3a ; `TourStepView` et `TourEvent` reprennent la forme de la vue serveur ; `Rect` est défini une seule fois (Task 1) et utilisé par `blurImage` et `BlurPicker` (Task 2) ; `onShots` est le `replaceShots` de `NewJob` (plan 3b).
- **Risques connus** : le rendu React et le canvas ne sont pas testés automatiquement (le front n'a pas d'infrastructure de test de composants) : la logique est isolée dans `tourReview.ts` et le reste se vérifie par la compilation et l'essai manuel de la Task 4 ; la pixellisation par blocs de 24 pixels rend le texte illisible aux résolutions usuelles de captures, à confirmer à l'essai ; l'ordre des captures est celui du parcours, l'ordre narratif proposé par l'IA n'est plus appliqué par défaut ; les modifications non validées sont perdues en quittant l'étape.
