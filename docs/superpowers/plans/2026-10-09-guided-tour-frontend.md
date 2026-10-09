# Visite guidée — sous-projet 3b : le flow côté front — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Rendre le parcours « Je vous montre » utilisable de bout en bout dans l'interface de Studio : carte de choix, étape `Visite` (adresse, détection de l'extension, enregistrement, analyse), préremplissage du formulaire et des captures, avec un simulateur de développement qui remplace l'extension tant qu'elle n'existe pas.

**Architecture :** Les règles pures (protocole page ↔ extension, mise en forme de l'analyse, faux journal) vivent dans trois modules TypeScript sans React ni accès DOM au chargement, testés avec `node --test` (Node 24 exécute le TypeScript sans compilation). Un client d'API (`tourApi.ts`) enveloppe les routes des sous-projets 2 et 3a. `TourStep.tsx` suit le modèle de `DeckStep.tsx` (reste monté, masqué hors de son étape, signale « occupé » à `NewJob`). `NewJob.tsx`, `ChoiceScreen.tsx` et `draft.ts` reçoivent le quatrième parcours. La revue détaillée (étapes éditables, floutage) est le sous-projet 3c : ici les captures proposées par l'IA sont chargées telles quelles dans l'étape Médias.

**Tech Stack :** React 19, TypeScript 7, Vite 8, `node:test` (Node 24), routes `/api/tours` et `/ext/tours` existantes. Aucune dépendance nouvelle.

Spec : [docs/superpowers/specs/2026-10-09-guided-tour-design.md](../specs/2026-10-09-guided-tour-design.md). Plans précédents (fusionnés dans `main`) : [1](2026-10-09-guided-tour-contract.md), [2](2026-10-09-guided-tour-reception.md), [3a](2026-10-09-guided-tour-analysis.md).

## Global Constraints

- Le jeton de session n'est jamais écrit dans le brouillon (`localStorage`) : le brouillon ne garde que `tourUrl`, `tourId`, `tourTarget`, `tourStepCount`, `tourDone`.
- Avis de confidentialité affiché dans l'étape : le parcours et les captures sont envoyés à Studio puis aux modèles GitHub Copilot ; utiliser des données de démonstration.
- Protocole page ↔ extension : messages `window.postMessage` sur la même fenêtre et la même origine uniquement ; les messages reçus sont toujours non fiables (type, taille et valeurs bornés par `parseExtMessage`).
- L'adresse saisie doit être une URL `http(s)` ; le serveur la valide aussi.
- Le simulateur n'est accessible qu'en développement (`import.meta.env.DEV`) et envoie exactement ce que fera l'extension : `PUT /ext/tours/:id` avec `Authorization: Bearer <jeton>`.
- Les parcours existants (`tech`, `general`, `deck`) ne changent pas de comportement.
- Textes d'interface en français, avec les mêmes conventions typographiques que le reste de l'application (apostrophe courbe `’` dans les libellés).
- Les modules testés avec `node --test` ne font aucun accès DOM au chargement, n'importent leurs voisins locaux que par `import type`, et n'utilisent ni `enum` ni `namespace` (seule la syntaxe effaçable du TypeScript est supportée sans compilation).
- `npm run build -w apps/studio` (`tsc --noEmit && vite build`) et `npm test -w apps/studio` doivent rester verts.

## Structure des fichiers

| Fichier | Rôle |
|---|---|
| `apps/studio/web/src/tourBridge.ts` (nouveau) | Protocole page ↔ extension : `parseExtMessage`, `isHttpUrl`, `listen`, `bridge`, `detectExtension` |
| `apps/studio/web/src/tourFlow.ts` (nouveau) | Règles pures : `storyboard`, `hostOf`, `pickShots`, `formValues`, `markdownRequest`, type `TourAnalysis` |
| `apps/studio/web/src/tourSimulator.ts` (nouveau) | `fakeJournal` (pur) et `simulateTour` (envoi dev) |
| `apps/studio/web/src/tourBridge.test.ts`, `tourFlow.test.ts`, `tourSimulator.test.ts` (nouveaux) | Tests `node:test` |
| `apps/studio/web/src/tourApi.ts` (nouveau) | Client des routes `/api/tours` : création, attente de réception, analyse, document, captures |
| `apps/studio/web/src/deckApi.ts` | `waitForAnalysis` devient générique |
| `apps/studio/web/src/TourStep.tsx` (nouveau) | Étape `Visite` |
| `apps/studio/web/src/draft.ts` | `Kind` `tour` et champs `tour*` |
| `apps/studio/web/src/ChoiceScreen.tsx` | Carte « Je vous montre » |
| `apps/studio/web/src/NewJob.tsx` | Étapes, routage, étape `Visite`, récapitulatif, nettoyage de la session |
| `apps/studio/web/src/styles.css` | Grille de 4 cartes |
| `apps/studio/package.json`, `apps/studio/tsconfig.json`, `apps/studio/vite.config.ts` | Tests du front, exclusion des tests de `tsc`, proxy `/ext` |
| `docs/superpowers/specs/2026-10-09-guided-tour-design.md` | Déjà mis à jour : section « Protocole page ↔ extension » |

---

### Task 1 : Logique pure, protocole et infrastructure de test du front

**Files:**
- Create: `apps/studio/web/src/tourBridge.ts`, `tourFlow.ts`, `tourSimulator.ts`
- Create: `apps/studio/web/src/tourBridge.test.ts`, `tourFlow.test.ts`, `tourSimulator.test.ts`
- Modify: `apps/studio/package.json` (script `test`), `apps/studio/tsconfig.json` (`exclude`), `apps/studio/vite.config.ts` (proxy `/ext`)

**Interfaces:**
- Produces (`tourBridge.ts`) :
  - `type ExtMessage = { type: 'pong'; version: string } | { type: 'started' } | { type: 'state'; recording: boolean; events: number; shots: number } | { type: 'uploaded' } | { type: 'error'; message: string }`
  - `parseExtMessage(data: unknown): ExtMessage | undefined` : n'accepte que `{ source: 'teamspark-ext', type, … }` ; `version` 20 caractères au plus, `message` 300 caractères au plus (défaut `L'extension a signalé une erreur.`), compteurs entiers entre 0 et 1 000 000 (sinon 0), `recording` vrai seulement si `=== true`.
  - `isHttpUrl(v: string): boolean`
  - `listen(onMessage): () => void` : écoute `message` (même fenêtre, même origine) et retourne le désabonnement.
  - `bridge.ping()`, `bridge.start({ id, token, url })`, `bridge.cancel()` : émettent `{ source: 'teamspark-studio', type: 'ping' | 'start' | 'cancel', … }` vers `location.origin`.
  - `detectExtension(timeoutMs = 1500): Promise<string | undefined>` : version annoncée par `pong`, ou `undefined` au bout du délai.
- Produces (`tourFlow.ts`) :
  - `type TourAnalysis = { description, audience, useCase, features: string; stepLabels: string[]; interpretation: string; shots: { id, caption, reason: string }[]; sequences: { title, description: string }[] }` (forme retournée par `readTourAnalysis`, plan 3a).
  - `storyboard(sequences): string` ; `hostOf(url): string` (`''` si invalide) ; `pickShots(a, available: string[]): { id, caption }[]` (propositions connues, 8 au plus ; à défaut les 8 premières captures sans légende) ; `formValues(a, title)` ; `markdownRequest(a, title)` → `{ title, context, interpretation, labels }`.
- Produces (`tourSimulator.ts`) : `fakeJournal(target, now = Date.now())` (journal valide de 9 événements et 2 captures `s04.png` et `s09.png`) ; `simulateTour({ id, token, target }): Promise<void>` (génère deux captures sur un canvas et fait le `PUT`).

- [ ] **Step 1 : écrire les tests qui échouent**

```ts
// apps/studio/web/src/tourBridge.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isHttpUrl, parseExtMessage } from './tourBridge.ts';

const ext = (m: Record<string, unknown>) => ({ source: 'teamspark-ext', ...m });

test('parseExtMessage : messages valides de l\'extension', () => {
  assert.deepEqual(parseExtMessage(ext({ type: 'pong', version: '1.2.0' })), { type: 'pong', version: '1.2.0' });
  assert.deepEqual(parseExtMessage(ext({ type: 'state', recording: true, events: 12, shots: 3 })), { type: 'state', recording: true, events: 12, shots: 3 });
  assert.deepEqual(parseExtMessage(ext({ type: 'started' })), { type: 'started' });
  assert.deepEqual(parseExtMessage(ext({ type: 'uploaded' })), { type: 'uploaded' });
  assert.deepEqual(parseExtMessage(ext({ type: 'error', message: 'Refusé' })), { type: 'error', message: 'Refusé' });
});

test('parseExtMessage : tout le reste est ignoré ou borné', () => {
  for (const bad of [null, undefined, 'x', 5, [], {}, { type: 'pong' }, { source: 'teamspark-studio', type: 'pong' }, ext({ type: 'inconnu' }), { source: 'teamspark-ext' }]) {
    assert.equal(parseExtMessage(bad), undefined);
  }
  assert.deepEqual(parseExtMessage(ext({ type: 'pong', version: 'v'.repeat(100) })), { type: 'pong', version: 'v'.repeat(20) });
  assert.deepEqual(parseExtMessage(ext({ type: 'state', recording: 'oui', events: -1, shots: 1.5 })), { type: 'state', recording: false, events: 0, shots: 0 });
  assert.deepEqual(parseExtMessage(ext({ type: 'error', message: 42 })), { type: 'error', message: "L'extension a signalé une erreur." });
});

test('isHttpUrl : seulement http et https', () => {
  assert.ok(isHttpUrl('https://app.example.com/x'));
  assert.ok(isHttpUrl('http://localhost:3000'));
  for (const bad of ['', 'app.example.com', 'ftp://x', 'javascript:alert(1)', 'https://']) assert.equal(isHttpUrl(bad), false);
});
```

```ts
// apps/studio/web/src/tourFlow.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formValues, hostOf, markdownRequest, pickShots, storyboard } from './tourFlow.ts';

const analysis = {
  description: 'Un outil de rapports',
  audience: 'Équipes ventes',
  useCase: '1. Se connecter',
  features: '- Rapports',
  stepLabels: ['Connexion', 'Tableau de bord'],
  interpretation: 'Un outil simple.',
  shots: [{ id: 's09', caption: 'Rapport', reason: 'résultat' }, { id: 'zzz', caption: 'inconnue', reason: '' }, { id: 's04', caption: '', reason: '' }],
  sequences: [{ title: 'Accroche', description: 'Le tableau de bord' }, { title: 'Résultat', description: '' }],
};

test('storyboard : une ligne numérotée par séquence', () => {
  assert.equal(storyboard(analysis.sequences), '1. Accroche — Le tableau de bord\n2. Résultat');
  assert.equal(storyboard([]), '');
});

test('hostOf : nom d\'hôte ou chaîne vide', () => {
  assert.equal(hostOf('https://app.example.com/x'), 'app.example.com');
  assert.equal(hostOf('pas une url'), '');
});

test('pickShots : propositions connues, repli sur les premières captures, 8 au plus', () => {
  assert.deepEqual(pickShots(analysis, ['s04', 's09']), [{ id: 's09', caption: 'Rapport' }, { id: 's04', caption: '' }]);
  const many = Array.from({ length: 12 }, (_, i) => `c${i}`);
  assert.deepEqual(pickShots({ ...analysis, shots: [] }, many), many.slice(0, 8).map((id) => ({ id, caption: '' })));
  const proposed = many.map((id) => ({ id, caption: id, reason: '' }));
  assert.equal(pickShots({ ...analysis, shots: proposed }, many).length, 8);
  assert.deepEqual(pickShots({ ...analysis, shots: [{ id: 'zzz', caption: 'x', reason: '' }] }, ['a']), [{ id: 'a', caption: '' }]);
});

test('formValues et markdownRequest reprennent l\'analyse', () => {
  assert.deepEqual(formValues(analysis, 'app.example.com'), {
    title: 'app.example.com',
    description: 'Un outil de rapports',
    useCase: '1. Se connecter',
    audience: 'Équipes ventes',
    features: '- Rapports',
  });
  assert.deepEqual(markdownRequest(analysis, 'app.example.com'), {
    title: 'app.example.com',
    context: 'Un outil de rapports',
    interpretation: 'Un outil simple.',
    labels: ['Connexion', 'Tableau de bord'],
  });
});
```

```ts
// apps/studio/web/src/tourSimulator.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildVisit } from '../../server/tour.mjs';
import { fakeJournal } from './tourSimulator.ts';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);

test('fakeJournal : accepté par la validation serveur et rendu en visite.md', () => {
  const { tour, markdown } = buildVisit(fakeJournal('https://app.example.com/accueil?x=1'), { 's04.png': PNG, 's09.png': PNG });
  assert.equal(tour.target, 'https://app.example.com/');
  assert.equal(tour.events.length, 9);
  assert.equal(tour.shots.length, 2);
  assert.match(markdown, /1\. Connexion — https:\/\/app\.example\.com\/login/);
});
```

- [ ] **Step 2 : brancher l'exécution des tests du front et vérifier l'échec**

Dans `apps/studio/package.json`, remplacer le script `test` par `"test": "node --test server/*.test.mjs web/src/*.test.ts"`.

Dans `apps/studio/tsconfig.json`, ajouter après la ligne `"include": ["web/src", "vite.config.ts"]` (sans oublier la virgule) : `"exclude": ["web/src/**/*.test.ts"]` — les tests sont exécutés par Node, pas compilés par `tsc`.

Dans `apps/studio/vite.config.ts`, remplacer la ligne `server: { proxy: … }` par :

```ts
  server: { proxy: { '/api': 'http://localhost:3001', '/auth': 'http://localhost:3001', '/ext': 'http://localhost:3001' } },
```

Run: `node --test web/src/*.test.ts` depuis `apps/studio` (ou `npm test -w apps/studio`)
Expected: FAIL avec `Cannot find module './tourBridge.ts'` (puis `./tourFlow.ts`, `./tourSimulator.ts`).

- [ ] **Step 3 : écrire l'implémentation**

```ts
// apps/studio/web/src/tourBridge.ts
// Protocole page ↔ extension : postMessage sur la même fenêtre, relayé par le script de contenu de l'extension (injecté sur l'origine de Studio seulement).
export type ExtMessage =
  | { type: 'pong'; version: string }
  | { type: 'started' }
  | { type: 'state'; recording: boolean; events: number; shots: number }
  | { type: 'uploaded' }
  | { type: 'error'; message: string };

const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1_000_000 ? (v as number) : 0);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

// Ce qui arrive par postMessage est non fiable : on ne garde que des valeurs bornées.
export function parseExtMessage(data: unknown): ExtMessage | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const d = data as Record<string, unknown>;
  if (d.source !== 'teamspark-ext') return undefined;
  switch (d.type) {
    case 'pong':
      return { type: 'pong', version: text(d.version, 20) };
    case 'started':
      return { type: 'started' };
    case 'state':
      return { type: 'state', recording: d.recording === true, events: count(d.events), shots: count(d.shots) };
    case 'uploaded':
      return { type: 'uploaded' };
    case 'error':
      return { type: 'error', message: text(d.message, 300) || "L'extension a signalé une erreur." };
    default:
      return undefined;
  }
}

export const isHttpUrl = (v: string) => {
  try {
    const p = new URL(v).protocol;
    return p === 'http:' || p === 'https:';
  } catch {
    return false;
  }
};

const send = (msg: Record<string, unknown>) => window.postMessage({ source: 'teamspark-studio', ...msg }, location.origin);

export const bridge = {
  ping: () => send({ type: 'ping' }),
  start: (t: { id: string; token: string; url: string }) => send({ type: 'start', ...t }),
  cancel: () => send({ type: 'cancel' }),
};

// Même fenêtre et même origine seulement : une autre page ou une iframe ne peut pas se faire passer pour l'extension.
export function listen(onMessage: (m: ExtMessage) => void) {
  const handler = (e: MessageEvent) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const m = parseExtMessage(e.data);
    if (m) onMessage(m);
  };
  addEventListener('message', handler);
  return () => removeEventListener('message', handler);
}

export function detectExtension(timeoutMs = 1500): Promise<string | undefined> {
  return new Promise((resolve) => {
    const stop = listen((m) => {
      if (m.type !== 'pong') return;
      clearTimeout(timer);
      stop();
      resolve(m.version || 'inconnue');
    });
    const timer = setTimeout(() => (stop(), resolve(undefined)), timeoutMs);
    bridge.ping();
  });
}
```

```ts
// apps/studio/web/src/tourFlow.ts
export type TourAnalysis = {
  description: string;
  audience: string;
  useCase: string;
  features: string;
  stepLabels: string[];
  interpretation: string;
  shots: { id: string; caption: string; reason: string }[];
  sequences: { title: string; description: string }[];
};

const MAX_SCREENS = 8;

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

// Même convention que le parcours PowerPoint : le storyboard proposé devient le « contenu souhaité », modifiable à l'étape Style.
export const storyboard = (sequences: TourAnalysis['sequences']) =>
  sequences.map((s, i) => `${i + 1}. ${[s.title, s.description].filter(Boolean).join(' — ')}`).join('\n');

// Les captures proposées par l'IA, si elles existent encore ; sinon les premières de la visite.
export function pickShots(a: TourAnalysis, available: string[]) {
  const proposed = a.shots.filter((s) => available.includes(s.id)).slice(0, MAX_SCREENS);
  if (proposed.length) return proposed.map(({ id, caption }) => ({ id, caption }));
  return available.slice(0, MAX_SCREENS).map((id) => ({ id, caption: '' }));
}

export const formValues = (a: TourAnalysis, title: string) => ({
  title,
  description: a.description,
  useCase: a.useCase,
  audience: a.audience,
  features: a.features,
});

export const markdownRequest = (a: TourAnalysis, title: string) => ({
  title,
  context: a.description,
  interpretation: a.interpretation,
  labels: a.stepLabels,
});
```

```ts
// apps/studio/web/src/tourSimulator.ts
// Remplace l'extension en développement : même journal, même envoi (PUT /ext/tours/:id) que l'extension réelle.
export function fakeJournal(target: string, now = Date.now()) {
  const origin = new URL(target).origin;
  return {
    version: 1,
    startedAt: new Date(now - 329_000).toISOString(),
    endedAt: new Date(now).toISOString(),
    target: origin,
    events: [
      { t: 0, type: 'navigate', url: `${origin}/login`, title: 'Connexion' },
      { t: 4200, type: 'input', field: { label: 'Email', kind: 'email' }, value: 'demo@example.com' },
      { t: 5100, type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true },
      { t: 6000, type: 'click', target: { role: 'button', text: 'Se connecter' }, url: `${origin}/login` },
      { t: 9300, type: 'navigate', url: `${origin}/dashboard`, title: 'Tableau de bord', shot: 's04' },
      { t: 12000, type: 'click', target: { role: 'button', text: 'Nouveau rapport' } },
      { t: 13500, type: 'input', field: { label: 'Nom du rapport', kind: 'text' }, value: 'Ventes T3' },
      { t: 14800, type: 'submit' },
      { t: 15200, type: 'mark', note: 'Rapport créé', shot: 's09' },
    ],
    shots: [
      { id: 's04', t: 9300, url: `${origin}/dashboard`, file: 's04.png' },
      { id: 's09', t: 15200, url: `${origin}/dashboard`, file: 's09.png' },
    ],
  };
}

function placeholder(label: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000038';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#ffc33c';
  g.font = 'bold 64px sans-serif';
  g.fillText(label, 80, 200);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas indisponible.'))), 'image/png'));
}

export async function simulateTour(t: { id: string; token: string; target: string }) {
  const form = new FormData();
  form.set('journal', JSON.stringify(fakeJournal(t.target)));
  form.set('s04.png', await placeholder('Tableau de bord'), 's04.png');
  form.set('s09.png', await placeholder('Rapport créé'), 's09.png');
  const r = await fetch(`/ext/tours/${t.id}`, { method: 'PUT', headers: { Authorization: `Bearer ${t.token}` }, body: form });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Simulation impossible.');
}
```

- [ ] **Step 4 : lancer les tests et la compilation**

Run: `node --test web/src/*.test.ts` depuis `apps/studio`
Expected: PASS (7 tests), sans avertissement.

Run: `npm test -w apps/studio` depuis la racine
Expected: PASS (suite serveur et tests du front).

Run: `npm run build -w apps/studio`
Expected: `tsc --noEmit` sans erreur, puis build Vite réussi.

- [ ] **Step 5 : commit**

```bash
git add apps/studio/web/src/tourBridge.ts apps/studio/web/src/tourFlow.ts apps/studio/web/src/tourSimulator.ts apps/studio/web/src/tourBridge.test.ts apps/studio/web/src/tourFlow.test.ts apps/studio/web/src/tourSimulator.test.ts apps/studio/package.json apps/studio/tsconfig.json apps/studio/vite.config.ts
git commit -m "feat(studio): logique pure et protocole du parcours Je vous montre"
```

---

### Task 2 : Client d'API et composant d'étape (`tourApi.ts`, `TourStep.tsx`)

**Files:**
- Create: `apps/studio/web/src/tourApi.ts`
- Create: `apps/studio/web/src/TourStep.tsx`
- Modify: `apps/studio/web/src/deckApi.ts` (`waitForAnalysis` générique)
- Modify: `apps/studio/web/src/draft.ts` (types des champs `tour*` seulement, ajoutés ici car `TourStep` les lit)

**Interfaces:**
- Consumes: `tourBridge.ts` et `tourFlow.ts` (Task 1) ; routes `POST /api/tours`, `GET /api/tours/:id`, `DELETE /api/tours/:id`, `POST /api/tours/:id/analyze`, `POST /api/tours/:id/markdown`, `GET /api/tours/:id/shots/:shot` (plans 2 et 3a) ; `GET /api/jobs/:id` (existant).
- Produces:
  - `deckApi.waitForAnalysis<T = DeckAnalysis>(id, onLog): Promise<{ title: string; analysis: T }>` (comportement inchangé pour le parcours PowerPoint).
  - `tourApi.ts` : `type TourSession = { id, token, target, tokenExpiresAt }` ; `type TourView = { id, status: 'waiting' | 'received', target, expiresAt, tour?: { shots: { id, ext }[] }, steps?: { title }[], markdown? }` ; `createTour(url)`, `getTour(id)` (404 → message `La session de visite a expiré : recommencez.`), `discardTour(id)` (n'échoue jamais), `waitForTour(id, signal)` (interroge toutes les 2 s jusqu'à `received`, s'arrête sur `AbortSignal`), `analyzeTour(id, title, onLog)`, `fetchTourMarkdown(id, body)`, `fetchTourShot(id, shotId): Promise<File>`.
  - `draft.ts` : `Draft` gagne `tourUrl: string`, `tourId: string`, `tourTarget: string`, `tourStepCount: number`, `tourDone: boolean`, avec les valeurs `''`, `''`, `''`, `0`, `false` dans `EMPTY`.
  - `TourStep` : props `{ draft, update, fill, hidden, onBusy, onShots }` (mêmes types que `DeckStep` ; `onShots(items: { file: File; caption: string }[])`).

- [ ] **Step 1 : étendre le brouillon et rendre `waitForAnalysis` générique**

Dans `apps/studio/web/src/draft.ts`, ajouter dans le type `Draft`, après `deckDone: boolean;` :

```ts
  tourUrl: string;
  tourId: string;
  tourTarget: string;
  tourStepCount: number;
  tourDone: boolean;
```

et dans `EMPTY`, après `deckDone: false,` :

```ts
  tourUrl: '',
  tourId: '',
  tourTarget: '',
  tourStepCount: 0,
  tourDone: false,
```

Dans `apps/studio/web/src/deckApi.ts`, remplacer la signature de `waitForAnalysis` par :

```ts
export async function waitForAnalysis<T = DeckAnalysis>(id: string, onLog: (line: string) => void): Promise<{ title: string; analysis: T }> {
```

(le corps ne change pas).

- [ ] **Step 2 : écrire le client d'API**

```ts
// apps/studio/web/src/tourApi.ts
import { waitForAnalysis } from './deckApi';
import type { TourAnalysis } from './tourFlow';

export type TourSession = { id: string; token: string; target: string; tokenExpiresAt: number };
export type TourView = {
  id: string;
  status: 'waiting' | 'received';
  target: string;
  expiresAt: number;
  tour?: { shots: { id: string; ext: 'png' | 'jpg' }[] };
  steps?: { title: string }[];
  markdown?: string;
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function json<T>(r: Response, fallback: string): Promise<T> {
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? fallback);
  return body as T;
}

export const createTour = (url: string) =>
  fetch('/api/tours', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ url }) }).then((r) => json<TourSession>(r, 'Impossible de démarrer la visite.'));

export async function getTour(id: string): Promise<TourView> {
  const r = await fetch(`/api/tours/${id}`);
  if (r.status === 404) throw new Error('La session de visite a expiré : recommencez.');
  return json<TourView>(r, 'Visite indisponible.');
}

// Un échec de nettoyage ne doit jamais gêner l'utilisateur : la session expire de toute façon.
export const discardTour = (id: string) => fetch(`/api/tours/${id}`, { method: 'DELETE' }).then(() => undefined, () => undefined);

const delay = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(timer), reject(new DOMException('Annulé', 'AbortError'))), { once: true });
  });

export async function waitForTour(id: string, signal: AbortSignal): Promise<TourView> {
  for (;;) {
    signal.throwIfAborted();
    const view = await getTour(id);
    if (view.status === 'received') return view;
    await delay(2000, signal);
  }
}

export async function analyzeTour(id: string, title: string, onLog: (line: string) => void) {
  const r = await fetch(`/api/tours/${id}/analyze`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ title }) });
  const { id: jobId } = await json<{ id: string }>(r, 'Analyse impossible.');
  return waitForAnalysis<TourAnalysis>(jobId, onLog);
}

export const fetchTourMarkdown = (id: string, body: object) =>
  fetch(`/api/tours/${id}/markdown`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) })
    .then((r) => json<{ markdown: string }>(r, 'Document de visite indisponible.'))
    .then((b) => b.markdown);

export async function fetchTourShot(id: string, shotId: string): Promise<File> {
  const r = await fetch(`/api/tours/${id}/shots/${shotId}`);
  if (!r.ok) throw new Error('Cette visite a expiré : recommencez.');
  const blob = await r.blob();
  return new File([blob], `${shotId}.${blob.type === 'image/jpeg' ? 'jpg' : 'png'}`, { type: blob.type });
}
```

- [ ] **Step 3 : écrire le composant d'étape**

```tsx
// apps/studio/web/src/TourStep.tsx
import { useEffect, useRef, useState } from 'react';
import type { Draft } from './draft';
import Journal from './Journal';
import { analyzeTour, createTour, discardTour, fetchTourMarkdown, fetchTourShot, waitForTour, type TourSession } from './tourApi';
import { bridge, detectExtension, isHttpUrl, listen } from './tourBridge';
import { formValues, hostOf, markdownRequest, pickShots, storyboard, type TourAnalysis } from './tourFlow';
import { simulateTour } from './tourSimulator';

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  hidden: boolean;
  onBusy: (busy: boolean) => void;
  onShots: (items: { file: File; caption: string }[]) => void;
};

type Phase = 'idle' | 'recording' | 'analysing';

// Reste monté (masqué) hors de son étape : une visite ou une analyse en cours survit à la navigation.
export default function TourStep({ draft, update, fill, hidden, onBusy, onShots }: Props) {
  const [version, setVersion] = useState<string | undefined | null>(null); // null : détection en cours
  const [phase, setPhase] = useState<Phase>('idle');
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [errorLog, setErrorLog] = useState<string[]>([]);
  const [session, setSession] = useState<TourSession>();
  const [result, setResult] = useState<TourAnalysis>();
  const abort = useRef<AbortController | undefined>(undefined);
  const busy = phase !== 'idle';
  const url = draft.tourUrl;
  const canStart = isHttpUrl(url.trim()) && (!!version || import.meta.env.DEV);

  useEffect(() => onBusy(busy), [busy, onBusy]);
  useEffect(() => {
    detectExtension().then(setVersion);
  }, []);
  useEffect(
    () =>
      listen((m) => {
        if (m.type === 'state') setProgress(`${m.events} actions et ${m.shots} captures enregistrées`);
        else if (m.type === 'error') setError(m.message);
      }),
    [],
  );
  useEffect(() => () => abort.current?.abort(), []);

  async function start() {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setError('');
    setErrorLog([]);
    setProgress('');
    setResult(undefined);
    if (draft.tourId) void discardTour(draft.tourId);
    update({ tourDone: false, tourId: '' });
    setPhase('recording');
    setStatus('Création de la session…');
    try {
      const created = await createTour(url.trim());
      setSession(created);
      update({ tourId: created.id, tourTarget: created.target });
      bridge.start({ id: created.id, token: created.token, url: created.target });
      setStatus('Enregistrement en cours : naviguez dans l’onglet ouvert par l’extension, puis arrêtez l’enregistrement depuis l’extension.');
      const view = await waitForTour(created.id, ctl.signal);

      setPhase('analysing');
      setStatus('Analyse de la visite…');
      const title = hostOf(created.target);
      const { analysis } = await analyzeTour(created.id, title, setStatus);
      setStatus('Chargement des captures…');
      const picked = pickShots(analysis, (view.tour?.shots ?? []).map((s) => s.id));
      const files = await Promise.all(picked.map(async (p) => ({ file: await fetchTourShot(created.id, p.id), caption: p.caption })));
      const markdown = await fetchTourMarkdown(created.id, markdownRequest(analysis, title));
      if (ctl.signal.aborted) return;
      fill(formValues(analysis, title));
      const board = storyboard(analysis.sequences);
      update({ repoContext: markdown, tourDone: true, tourStepCount: view.steps?.length ?? 0, ...(board && { focus: board }) });
      onShots(files);
      setResult(analysis);
    } catch (err) {
      if (ctl.signal.aborted) return;
      setError((err as Error).message);
      setErrorLog((err as { log?: string[] }).log ?? []);
    } finally {
      if (!ctl.signal.aborted) {
        setPhase('idle');
        setStatus('');
      }
    }
  }

  function abandon() {
    abort.current?.abort();
    bridge.cancel();
    if (session) void discardTour(session.id);
    setSession(undefined);
    update({ tourId: '', tourDone: false });
    setPhase('idle');
    setStatus('');
    setProgress('');
  }

  async function simulate() {
    if (!session) return;
    try {
      await simulateTour(session);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="panel" hidden={hidden}>
      <h2>Visite guidée</h2>
      <label>
        Adresse du site ou de l’application à présenter
        <input
          type="text"
          inputMode="url"
          value={url}
          disabled={busy}
          onChange={(e) => update({ tourUrl: e.target.value })}
          placeholder="https://app.exemple.com"
        />
      </label>
      <p className="hint" role="status">
        {version === null
          ? 'Recherche de l’extension TeamSpark…'
          : version
            ? `Extension TeamSpark détectée (version ${version}).`
            : 'Extension TeamSpark introuvable : installez-la, puis rechargez cette page.'}
      </p>
      <p className="hint">
        Vous vous connectez et naviguez vous-même. Le parcours (pages, clics, saisies hors champs sensibles) et des captures d’écran sont envoyés à Studio puis aux modèles GitHub Copilot pour l’analyse : utilisez des données de démonstration.
      </p>
      {busy ? (
        <button type="button" className="btn ghost" onClick={abandon}>Abandonner la visite</button>
      ) : (
        <button type="button" className="btn ghost" disabled={!canStart} onClick={start}>
          {draft.tourDone ? 'Refaire une visite' : 'Démarrer la visite'}
        </button>
      )}
      {import.meta.env.DEV && phase === 'recording' && session && (
        <button type="button" className="btn ghost" onClick={simulate}>Simuler une visite (développement)</button>
      )}
      {busy && <p className="hint" role="status">{status}{progress && ` · ${progress}`}</p>}
      {!busy && draft.tourDone && (
        <>
          <p className="hint" role="status">Visite analysée ({draft.tourStepCount} étapes). Relisez et complétez les champs aux étapes suivantes.</p>
          {result && (
            <div className="deck-recap">
              {result.description && <p><b>Ce que l’IA a compris :</b> {result.description}</p>}
              {result.interpretation && <p><b>Interprétation :</b> {result.interpretation}</p>}
              {result.sequences.length > 0 && (
                <>
                  <p><b>Proposition de vidéo</b> (modifiable à l’étape « Style &amp; durée ») :</p>
                  <ol>
                    {result.sequences.map((s, i) => (
                      <li key={i}><b>{s.title}</b>{s.description && ` — ${s.description}`}</li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {error && errorLog.length > 0 && <Journal log={errorLog} open />}
    </section>
  );
}
```

- [ ] **Step 4 : vérifier la compilation**

Run: `npm run build -w apps/studio`
Expected: `tsc --noEmit` sans erreur (le composant n'est pas encore utilisé), build Vite réussi.

Run: `npm test -w apps/studio`
Expected: PASS (aucun changement de comportement côté tests).

- [ ] **Step 5 : commit**

```bash
git add apps/studio/web/src/tourApi.ts apps/studio/web/src/TourStep.tsx apps/studio/web/src/deckApi.ts apps/studio/web/src/draft.ts
git commit -m "feat(studio): client d'API et étape Visite du parcours Je vous montre"
```

---

### Task 3 : Intégration du parcours (`ChoiceScreen`, `NewJob`, styles)

**Files:**
- Modify: `apps/studio/web/src/draft.ts` (type `Kind`)
- Modify: `apps/studio/web/src/ChoiceScreen.tsx`
- Modify: `apps/studio/web/src/NewJob.tsx`
- Modify: `apps/studio/web/src/styles.css`

**Interfaces:**
- Consumes: `TourStep`, `discardTour` (Task 2), champs `tour*` du brouillon (Task 2).
- Produces: le parcours `tour` (« Je vous montre », nom de flow `ShowFlow`) accessible depuis l'écran de choix, avec les étapes `Visite`, `Essentiel`, `Médias`, `Style & durée`, `Récapitulatif`.

- [ ] **Step 1 : ajouter le type de parcours et la carte de choix**

Dans `draft.ts`, remplacer `export type Kind = 'tech' | 'general' | 'deck';` par `export type Kind = 'tech' | 'general' | 'deck' | 'tour';`.

Dans `ChoiceScreen.tsx` :
- remplacer la ligne `export const FLOW_NAMES …` par :

```tsx
export const FLOW_NAMES: Record<Kind, string> = { tech: 'TechFlow', general: 'GenFlow', deck: 'PPTFlow', tour: 'ShowFlow' };
```

- ajouter dans le tableau `CARDS`, après l'objet `kind: 'deck'` (avant le `];` final) :

```tsx
  {
    kind: 'tour',
    logo: icon(
      <>
        <path d="M5 3l14 7-6 2-2 6z" />
        <path d="m13 13 5 5" />
      </>,
    ),
    text: 'Vous préférez montrer le produit en action.',
    points: ['Vous vous connectez et naviguez normalement', 'Parcours et captures enregistrés par l’extension', 'Mots de passe et champs sensibles masqués'],
  },
```

Dans `styles.css`, remplacer dans la règle `.kind-cards` la ligne `grid-template-columns: repeat(3, 1fr);` par `grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));` (la règle responsive à une colonne, plus bas, reste inchangée).

- [ ] **Step 2 : intégrer le parcours dans `NewJob.tsx`**

Appliquer ces modifications (relire le fichier avant d'éditer) :

1. Après `import Stepper, { type StepDef } from './Stepper';` ajouter :

```tsx
import TourStep from './TourStep';
import { discardTour } from './tourApi';
```

2. Remplacer la définition de `stepsFor` (et ajouter `TOUR_STEP`) :

```tsx
const DECK_STEP: StepDef = { id: 'deck', label: 'Présentation' };
const TOUR_STEP: StepDef = { id: 'tour', label: 'Visite' };
const stepsFor = (kind: Kind) =>
  kind === 'tech' ? ALL_STEPS : kind === 'deck' ? [DECK_STEP, ...ALL_STEPS.slice(1)] : kind === 'tour' ? [TOUR_STEP, ...ALL_STEPS.slice(1)] : ALL_STEPS.slice(1);
```

3. Dans `parseHash`, remplacer `(tech|general|deck)` par `(tech|general|deck|tour)`.

4. Dans `choose`, dans le bloc `if (draft.kind && draft.kind !== k) {`, ajouter avant `clear();` :

```tsx
      if (draft.tourId) void discardTour(draft.tourId);
```

5. Dans `problem`, ajouter après la ligne du parcours `deck` :

```tsx
    if (id === 'tour' && (!draft.tourDone || repoBusy)) return repoBusy ? 'Visite en cours…' : 'Faites d’abord une visite guidée.';
```

6. Après `const applyShots = …` ajouter :

```tsx
  const replaceShots = (items: { file: File; caption: string }[]) => {
    shots.forEach((s) => URL.revokeObjectURL(s.url));
    applyShots(items.map(({ file, caption }) => ({ id: nextId++, file, caption, url: URL.createObjectURL(file) })));
  };
```

7. Dans le bloc `{kind === 'deck' && ( <DeckStep … /> )}`, remplacer la prop `onSlides={(items) => { … }}` (les deux lignes `shots.forEach(...)` et `applyShots(...)`) par `onSlides={replaceShots}`, puis ajouter juste après ce bloc :

```tsx
      {kind === 'tour' && (
        <TourStep
          draft={draft}
          update={update}
          fill={fill}
          hidden={step.id !== 'tour'}
          onBusy={setRepoBusy}
          onShots={replaceShots}
        />
      )}
```

8. Dans le récapitulatif, après le bloc `{kind === 'deck' && ( <RecapCard title="Présentation" …>…</RecapCard> )}`, ajouter :

```tsx
          {kind === 'tour' && (
            <RecapCard title="Visite" onEdit={() => go(stepIndex('tour'))}>
              <p className="recap-text">{draft.tourTarget || '—'}</p>
              <p className="hint">{draft.tourStepCount} étapes observées ; le parcours est transmis comme contexte de la génération.</p>
            </RecapCard>
          )}
```

9. Remplacer la condition du bouton de navigation `((step.id === 'repo' || step.id === 'deck') && repoBusy)` par `((step.id === 'repo' || step.id === 'deck' || step.id === 'tour') && repoBusy)`.

10. Dans `submit`, remplacer :

```tsx
      clear();
      onStarted(body.id);
```

par :

```tsx
      if (draft.tourId) void discardTour(draft.tourId);
      clear();
      onStarted(body.id);
```

- [ ] **Step 3 : vérifier la compilation et les tests**

Run: `npm run build -w apps/studio`
Expected: `tsc --noEmit` sans erreur, build Vite réussi (le simulateur n'apparaît pas dans le bundle de production : `import.meta.env.DEV` vaut `false`).

Run: `npm test -w apps/studio`
Expected: PASS (suite serveur et tests du front).

- [ ] **Step 4 : vérification manuelle (à faire par une personne, hors agent)**

La connexion GitHub est nécessaire pour atteindre l'application ; l'agent ne peut pas l'exécuter. Avec un fichier `.env` valide dans `apps/studio`, lancer `npm run studio:dev`, ouvrir l'application et vérifier :
1. L'écran de choix affiche quatre cartes, dont « ShowFlow » (« Vous préférez montrer le produit en action »).
2. Le choix de cette carte ouvre l'étape « Visite » (étape 1 sur 5) ; sans extension, le message « Extension TeamSpark introuvable » s'affiche, mais le bouton « Démarrer la visite » est actif en développement.
3. Après saisie d'une adresse `https://…` et clic sur « Démarrer la visite », le bouton « Simuler une visite (développement) » apparaît ; un clic le fait passer à « Analyse de la visite… » puis, une fois l'analyse terminée, les champs de l'étape « Essentiel » sont préremplis et l'étape « Médias » contient les captures proposées.
4. « Abandonner la visite » ramène à l'état initial ; changer de type de parcours supprime la session (`GET /api/tours/<id>` renvoie 404).

- [ ] **Step 5 : commit**

```bash
git add apps/studio/web/src/draft.ts apps/studio/web/src/ChoiceScreen.tsx apps/studio/web/src/NewJob.tsx apps/studio/web/src/styles.css
git commit -m "feat(studio): parcours Je vous montre dans l'interface"
```

---

## Auto-revue

- **Couverture de la spec (sous-projet 3, partie front hors revue)** : carte de choix et nom de flow (Task 3), étape `Visite` avec ses états préparation, enregistrement, analyse (Task 2), détection de l'extension et instruction d'installation (Tasks 1 et 2), préremplissage du formulaire et des captures (Task 2), avis de confidentialité (Task 2), brouillon sans jeton ni valeurs (Tasks 2 et 3), « Abandonner » avec suppression de la session (Tasks 2 et 3), message d'expiration de session (Task 2), simulateur de développement (Task 1).
- **Hors de ce plan, couvert par la suite** : liste d'étapes éditable, valeurs masquables, sélection et floutage des captures, aperçu de `visite.md` (3c) ; extension, y compris la distribution (4). L'écran de revue de 3c remplacera le chargement direct des captures proposées.
- **Cohérence des signatures** : `TourAnalysis` correspond à la sortie de `readTourAnalysis` (plan 3a) ; `markdownRequest` produit exactement les champs lus par `POST /api/tours/:id/markdown` (`title`, `context`, `interpretation`, `labels`) ; `fakeJournal` est validé par `buildVisit` du serveur dans un test, ce qui évite toute dérive du simulateur ; `waitForAnalysis<T>` garde le comportement du parcours PowerPoint.
- **Risques connus** : aucun test automatisé du rendu React (le front n'en a pas) : la logique est isolée dans des modules purs et le composant se vérifie par la compilation et l'essai manuel de l'étape 4 ; le titre prérempli est le nom d'hôte du site (l'IA ne propose pas encore de titre) ; une visite rééditée depuis l'historique redevient un parcours `tech` avec son contexte (comportement existant pour tout parcours qui a un `repoContext`) ; l'extension (sous-projet 4) devra implémenter exactement le protocole de `tourBridge.ts`.
