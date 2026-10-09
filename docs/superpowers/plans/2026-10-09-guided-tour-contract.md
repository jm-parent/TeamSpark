# Visite guidée — sous-projet 1 : contrat de données — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Produire, côté serveur Studio, le contrat de données du parcours « Je vous montre » : validation stricte du journal d'une visite, masquage serveur des données sensibles, génération déterministe de `visite.md`, et un enregistreur factice pour tester la suite sans extension.

**Architecture :** Un module pur `tour.mjs` (aucune E/S, aucune dépendance nouvelle) enchaîne `parseTour` (validation) → `maskTour` (masquage) → `tourMarkdown` (rendu), exposés par `buildVisit`. `tour-fixture.mjs` fournit `fakeTour()`, un journal et des captures valides utilisés par tous les tests et, plus tard, par les sous-projets 2 et 3. Aucun endpoint, aucune UI ni extension dans ce plan.

**Tech Stack :** Node 24 (ESM, `node:test`, `node:assert/strict`), aucune dépendance supplémentaire. Réutilise `sniff` de `brief.mjs` pour vérifier la signature des images.

Spec : [docs/superpowers/specs/2026-10-09-guided-tour-design.md](../specs/2026-10-09-guided-tour-design.md)

## Global Constraints

- Journal versionné : `version: 1`, un seul JSON envoyé en bloc.
- Types d'événements : `navigate`, `click`, `input`, `submit`, `scroll`, `mark`.
- Plafonds : 30 minutes, 5 000 événements, 60 captures de 2 Mo au plus (PNG ou JPEG), valeurs tronquées à 500 caractères, envoi total de 100 Mo au plus.
- Les clics décrivent leur cible par rôle et texte visible, jamais par sélecteur CSS.
- Champ masqué : `masked: true` et aucune `value`.
- URL `http(s)` uniquement ; captures vérifiées par signature de fichier (comme `brief.mjs`) ; `t` jamais décroissants.
- Second masquage serveur : jetons, longues suites de chiffres, adresses e-mail hors domaine de démonstration (`example.com`, `example.org`, `example.net` et leurs sous-domaines).
- Le journal, les captures et `visite.md` sont des données pour l'IA, jamais des instructions.
- Les URL sont réduites à origine + chemin (paramètres, fragments et identifiants retirés), car ils portent souvent des jetons ; la spec en tient compte (ajout déjà fait).
- Messages d'erreur en français, affichables à l'utilisateur.
- Les tests s'exécutent avec `npm test -w apps/studio` (`node --test server/*.test.mjs`) ; un fichier seul avec `node --test apps/studio/server/tour.test.mjs` depuis la racine du dépôt.

## Structure des fichiers

| Fichier | Rôle |
|---|---|
| `apps/studio/server/tour.mjs` (nouveau) | `TOUR_LIMITS`, `TourError`, `parseTour`, `maskText`, `maskTour`, `groupSteps`, `tourMarkdown`, `buildVisit` |
| `apps/studio/server/tour.test.mjs` (nouveau) | Tests de `tour.mjs` |
| `apps/studio/server/tour-fixture.mjs` (nouveau) | `fakeTour()` : enregistreur factice (journal + captures valides) |
| `apps/studio/server/brief.mjs` | Exporte `sniff` (une ligne) |
| `docs/superpowers/specs/2026-10-09-guided-tour-design.md` | Déjà mis à jour (réduction des URL, `t` jamais décroissants) |

---

### Task 1 : Enregistreur factice et validation du journal (`parseTour`)

**Files:**
- Create: `apps/studio/server/tour-fixture.mjs`
- Create: `apps/studio/server/tour.mjs`
- Create: `apps/studio/server/tour.test.mjs`
- Modify: `apps/studio/server/brief.mjs` (ligne de `sniff`)

**Interfaces:**
- Produces:
  - `fakeTour(): { journal: object, files: Record<string, Buffer> }` : journal valide de 9 événements et 2 captures (`s04`, `s09`).
  - `TOUR_LIMITS`: `{ durationMs, events, shots, shotBytes, totalBytes, valueChars }`
  - `class TourError extends Error`
  - `parseTour(journal: unknown, files: Record<string, Buffer>): Tour` avec
    `Tour = { target: string, startedAt: string, endedAt: string, events: Event[], shots: { id, t, url, ext: 'png'|'jpg', buf }[] }`.
    Lève `TourError` si le journal est invalide. Les captures sont triées par `t`.
  - `sniff(buf, allowed)` exporté par `brief.mjs`.

- [ ] **Step 1 : écrire la fixture et les tests qui échouent**

```js
// apps/studio/server/tour-fixture.mjs
// Enregistreur factice : un journal valide et ses captures, pour tester sans l'extension.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);

export function fakeTour() {
  const journal = {
    version: 1,
    startedAt: '2026-10-09T10:02:11Z',
    endedAt: '2026-10-09T10:07:40Z',
    target: 'https://app.example.com',
    events: [
      { t: 0, type: 'navigate', url: 'https://app.example.com/login', title: 'Connexion' },
      { t: 4200, type: 'input', field: { label: 'Email', kind: 'email' }, value: 'demo@example.com' },
      { t: 5100, type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true },
      { t: 6000, type: 'click', target: { role: 'button', text: 'Se connecter' }, url: 'https://app.example.com/login' },
      { t: 9300, type: 'navigate', url: 'https://app.example.com/dashboard', title: 'Tableau de bord', shot: 's04' },
      { t: 12000, type: 'click', target: { role: 'button', text: 'Nouveau rapport' } },
      { t: 13500, type: 'input', field: { label: 'Nom du rapport', kind: 'text' }, value: 'Ventes T3' },
      { t: 14800, type: 'submit' },
      { t: 15200, type: 'mark', note: 'Rapport créé', shot: 's09' },
    ],
    shots: [
      { id: 's04', t: 9300, url: 'https://app.example.com/dashboard', file: 's04.png' },
      { id: 's09', t: 15200, url: 'https://app.example.com/dashboard', file: 's09.png' },
    ],
  };
  return { journal, files: { 's04.png': PNG, 's09.png': PNG } };
}
```

```js
// apps/studio/server/tour.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeTour } from './tour-fixture.mjs';
import { TOUR_LIMITS, TourError, parseTour } from './tour.mjs';

const rejects = (mutate, pattern) => {
  const { journal, files } = fakeTour();
  mutate(journal, files);
  assert.throws(() => parseTour(journal, files), (e) => e instanceof TourError && pattern.test(e.message));
};

test('journal nominal accepté', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);
  assert.equal(tour.target, 'https://app.example.com/');
  assert.equal(tour.events.length, 9);
  assert.deepEqual(tour.shots.map((s) => [s.id, s.ext]), [['s04', 'png'], ['s09', 'png']]);
});

test('rejets : structure, types, URL, ordre et plafonds', () => {
  rejects((j) => (j.version = 2), /Version/);
  rejects((j) => (j.events = []), /vide/);
  rejects((j) => (j.events[0].type = 'hover'), /type inconnu/);
  rejects((j) => (j.events[0].url = 'ftp://x/y'), /http\(s\)/);
  rejects((j) => (j.events[1].t = 9_000_000), /horodatage/);
  rejects((j) => (j.events[2].t = 100), /décroît/);
  rejects((j) => (j.endedAt = '2026-10-09T10:33:00Z'), /trop longue/);
  rejects((j) => (j.events = Array.from({ length: TOUR_LIMITS.events + 1 }, (_, i) => ({ t: i, type: 'scroll' }))), /5000/);
});

test('rejets : captures', () => {
  rejects((j, f) => (f['s04.png'] = Buffer.from('<html>')), /Capture 1/);
  rejects((j) => (j.shots[1].id = 's04'), /en double/);
  rejects((j) => (j.events[4].shot = 'zzz'), /inconnue/);
});

test('URL réduites à origine + chemin, mot de passe jamais conservé, valeurs tronquées', () => {
  const { journal, files } = fakeTour();
  journal.events[4].url = 'https://user:pw@app.example.com/dashboard?token=abc#frag';
  journal.events[2] = { t: 5100, type: 'input', field: { label: 'Mot de passe', kind: 'password' }, value: 'secret' };
  journal.events[6].value = 'x'.repeat(TOUR_LIMITS.valueChars + 1);
  const { events } = parseTour(journal, files);
  assert.equal(events[4].url, 'https://app.example.com/dashboard');
  assert.deepEqual([events[2].masked, events[2].value], [true, undefined]);
  assert.equal(events[6].value.length, TOUR_LIMITS.valueChars);
});

test('envoi total limité à 100 Mo', () => {
  const { journal, files } = fakeTour();
  const big = Buffer.concat([files['s04.png'], Buffer.alloc(1_990_000)]);
  journal.shots = Array.from({ length: 51 }, (_, i) => ({ id: `b${i}`, t: i, url: journal.target, file: `b${i}.png` }));
  journal.events = journal.events.map(({ shot, ...e }) => e);
  const all = Object.fromEntries(journal.shots.map((s) => [s.file, big]));
  assert.throws(() => parseTour(journal, all), /100 Mo/);
});
```

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run: `node --test apps/studio/server/tour.test.mjs`
Expected: FAIL avec `Cannot find module './tour.mjs'`.

- [ ] **Step 3 : exporter `sniff` et écrire l'implémentation minimale**

Dans `apps/studio/server/brief.mjs`, remplacer `const sniff = (buf, allowed) => ...` par `export const sniff = (buf, allowed) => ...` (le reste de la ligne est inchangé).

```js
// apps/studio/server/tour.mjs
import { sniff } from './brief.mjs';

export const TOUR_LIMITS = { durationMs: 30 * 60_000, events: 5_000, shots: 60, shotBytes: 2_000_000, totalBytes: 100_000_000, valueChars: 500 };

export class TourError extends Error {}

const EVENT_TYPES = ['navigate', 'click', 'input', 'submit', 'scroll', 'mark'];
const clip = (v, max) => String(v ?? '').trim().slice(0, max);

// Origine + chemin seulement : paramètres, fragments et identifiants d'URL portent souvent des jetons.
function httpUrl(v, at) {
  let u;
  try {
    u = new URL(String(v));
  } catch {
    throw new TourError(`${at} : URL invalide.`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new TourError(`${at} : seules les URL http(s) sont acceptées.`);
  return u.origin + u.pathname;
}

const validTime = (t) => Number.isInteger(t) && t >= 0 && t <= TOUR_LIMITS.durationMs;

function parseEvent(e, i) {
  const at = `Événement ${i + 1}`;
  if (!e || typeof e !== 'object' || !EVENT_TYPES.includes(e.type)) throw new TourError(`${at} : type inconnu.`);
  if (!validTime(e.t)) throw new TourError(`${at} : horodatage invalide.`);
  const out = { t: e.t, type: e.type };
  if (e.shot !== undefined) out.shot = clip(e.shot, 20);
  if (e.type === 'navigate') {
    out.url = httpUrl(e.url, at);
    out.title = clip(e.title, 200);
  } else if (e.type === 'click') {
    out.target = { role: clip(e.target?.role, 40), text: clip(e.target?.text, 200) };
    if (e.url !== undefined) out.url = httpUrl(e.url, at);
  } else if (e.type === 'input') {
    out.field = { label: clip(e.field?.label, 200), kind: clip(e.field?.kind, 40) };
    if (e.masked === true || out.field.kind === 'password') out.masked = true;
    else out.value = clip(e.value, TOUR_LIMITS.valueChars);
  } else if (e.type === 'mark') {
    out.note = clip(e.note, 500);
  }
  return out;
}

// Valide un journal déjà décodé (JSON.parse) et ses captures (nom de fichier → Buffer). Lève TourError.
export function parseTour(journal, files = {}) {
  if (!journal || journal.version !== 1) throw new TourError('Version de journal non prise en charge.');
  const startedAt = Date.parse(journal.startedAt);
  const endedAt = Date.parse(journal.endedAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt < startedAt) throw new TourError('Dates de visite invalides.');
  if (endedAt - startedAt > TOUR_LIMITS.durationMs) throw new TourError('Visite trop longue (30 minutes maximum).');
  const target = httpUrl(journal.target, 'Site de départ');

  if (!Array.isArray(journal.events) || !journal.events.length) throw new TourError('Visite vide.');
  if (journal.events.length > TOUR_LIMITS.events) throw new TourError(`Visite trop volumineuse (${TOUR_LIMITS.events} événements maximum).`);
  let prev = 0;
  const events = journal.events.map((e, i) => {
    const ev = parseEvent(e, i);
    if (ev.t < prev) throw new TourError(`Événement ${i + 1} : l'horodatage décroît.`);
    prev = ev.t;
    return ev;
  });

  const shotList = Array.isArray(journal.shots) ? journal.shots : [];
  if (shotList.length > TOUR_LIMITS.shots) throw new TourError(`${TOUR_LIMITS.shots} captures maximum.`);
  const ids = new Set();
  let total = 0;
  const shots = shotList.map((s, i) => {
    const at = `Capture ${i + 1}`;
    const id = clip(s?.id, 20);
    if (!/^[\w-]+$/.test(id) || ids.has(id)) throw new TourError(`${at} : identifiant invalide ou en double.`);
    ids.add(id);
    const buf = Object.hasOwn(files, s.file) ? files[s.file] : undefined;
    const ext = Buffer.isBuffer(buf) && buf.length <= TOUR_LIMITS.shotBytes && sniff(buf, ['png', 'jpg']);
    if (!ext) throw new TourError(`${at} : PNG ou JPEG de 2 Mo maximum.`);
    if (!validTime(s.t)) throw new TourError(`${at} : horodatage invalide.`);
    total += buf.length;
    return { id, t: s.t, url: httpUrl(s.url, at), ext, buf };
  });
  if (total > TOUR_LIMITS.totalBytes) throw new TourError('Envoi trop volumineux (100 Mo maximum).');
  for (const [i, ev] of events.entries())
    if (ev.shot !== undefined && !ids.has(ev.shot)) throw new TourError(`Événement ${i + 1} : capture « ${ev.shot} » inconnue.`);
  shots.sort((a, b) => a.t - b.t);

  return { target, startedAt: new Date(startedAt).toISOString(), endedAt: new Date(endedAt).toISOString(), events, shots };
}
```

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run: `node --test apps/studio/server/tour.test.mjs`
Expected: PASS (5 tests).

Run: `npm test -w apps/studio`
Expected: PASS (les tests de `brief.mjs` restent verts).

- [ ] **Step 5 : commit**

```bash
git add apps/studio/server/tour.mjs apps/studio/server/tour.test.mjs apps/studio/server/tour-fixture.mjs apps/studio/server/brief.mjs
git commit -m "feat(studio): validation du journal de visite guidée"
```

---

### Task 2 : Masquage serveur (`maskText`, `maskTour`)

**Files:**
- Modify: `apps/studio/server/tour.mjs` (ajout en fin de fichier)
- Modify: `apps/studio/server/tour.test.mjs`

**Interfaces:**
- Consumes: `Tour` de `parseTour` (Task 1).
- Produces:
  - `maskText(s: string): string` : remplace par `[masqué]` les adresses e-mail hors domaine de démonstration, jetons JWT, jetons à préfixe connu, longues suites de chiffres (12 à 19 chiffres, séparateurs espace ou tiret admis) et chaînes opaques de 32 caractères ou plus.
  - `maskTour(tour: Tour): Tour` : copie dont `value`, `note`, `title`, `target.text` et `field.label` sont masqués ; ne modifie pas l'entrée.

- [ ] **Step 1 : écrire les tests qui échouent**

Remplacer la ligne d'import de `./tour.mjs` par :

```js
import { TOUR_LIMITS, TourError, maskText, maskTour, parseTour } from './tour.mjs';
```

Ajouter à la fin de `tour.test.mjs` :

```js
test('maskText : e-mails réels, jetons, suites de chiffres', () => {
  assert.equal(maskText('demo@example.com'), 'demo@example.com');
  assert.equal(maskText('demo@mail.example.org'), 'demo@mail.example.org');
  assert.equal(maskText('ada@acme-corp.fr'), '[masqué]');
  assert.equal(maskText('ada@evil-example.com'), '[masqué]');
  assert.equal(maskText('carte 4111 1111 1111 1111 ok'), 'carte [masqué] ok');
  assert.equal(maskText('token ghp_abcdefghijklmnopqrstuvwxyz0123456789'), 'token [masqué]');
  assert.equal(maskText('Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk'), 'Bearer [masqué]');
  assert.equal(maskText('a'.repeat(32)), '[masqué]');
  assert.equal(maskText('a'.repeat(31)), 'a'.repeat(31));
  assert.equal(maskText('Ventes T3 2026-10-09'), 'Ventes T3 2026-10-09');
});

test('maskTour : masque value, note, title, texte de clic et libellé sans modifier l\'entrée', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);
  tour.events[1].value = 'ada@acme-corp.fr';
  tour.events[8].note = 'jeton ghp_abcdefghijklmnopqrstuvwxyz0123456789';
  tour.events[0].title = 'Compte 4111 1111 1111 1111';
  tour.events[3].target.text = 'ada@acme-corp.fr';
  tour.events[6].field.label = 'ada@acme-corp.fr';
  const masked = maskTour(tour);
  assert.equal(masked.events[1].value, '[masqué]');
  assert.equal(masked.events[8].note, 'jeton [masqué]');
  assert.equal(masked.events[0].title, 'Compte [masqué]');
  assert.equal(masked.events[3].target.text, '[masqué]');
  assert.equal(masked.events[6].field.label, '[masqué]');
  assert.equal(tour.events[1].value, 'ada@acme-corp.fr');
  assert.equal(masked.events[2].masked, true);
});
```

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run: `node --test apps/studio/server/tour.test.mjs`
Expected: FAIL (`maskText` non exporté).

- [ ] **Step 3 : écrire l'implémentation minimale**

Ajouter à la fin de `tour.mjs` :

```js
const MASK = '[masqué]';
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const DEMO_EMAIL = /@(?:[\w-]+\.)*example\.(?:com|org|net)$/i;
const SECRETS = [
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, // JWT
  /\b(?:ghp|gho|ghu|ghs|github_pat|sk|pk|xox[abp])[-_][A-Za-z0-9_-]{16,}/g, // jetons à préfixe connu
  /\b\d(?:[ -]?\d){11,18}\b/g, // numéros de carte, longues suites de chiffres
  /\b[A-Za-z0-9_-]{32,}\b/g, // chaînes opaques (ponytail: heuristique, un identifiant long et légitime sera masqué)
];

export function maskText(s) {
  let out = String(s).replace(EMAIL, (m) => (DEMO_EMAIL.test(m) ? m : MASK));
  for (const re of SECRETS) out = out.replace(re, MASK);
  return out;
}

// Second masquage, indépendant de celui de l'extension : le serveur ne fait pas confiance au client.
export function maskTour(tour) {
  return {
    ...tour,
    events: tour.events.map((e) => ({
      ...e,
      ...(e.value !== undefined && { value: maskText(e.value) }),
      ...(e.note !== undefined && { note: maskText(e.note) }),
      ...(e.title !== undefined && { title: maskText(e.title) }),
      ...(e.target && { target: { ...e.target, text: maskText(e.target.text) } }),
      ...(e.field && { field: { ...e.field, label: maskText(e.field.label) } }),
    })),
  };
}
```

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run: `node --test apps/studio/server/tour.test.mjs`
Expected: PASS (7 tests).

- [ ] **Step 5 : commit**

```bash
git add apps/studio/server/tour.mjs apps/studio/server/tour.test.mjs
git commit -m "feat(studio): masquage serveur des données sensibles d'une visite"
```

---

### Task 3 : Rendu de `visite.md` (`groupSteps`, `tourMarkdown`)

**Files:**
- Modify: `apps/studio/server/tour.mjs` (ajout en fin de fichier)
- Modify: `apps/studio/server/tour.test.mjs`

**Interfaces:**
- Consumes: `Tour` (Task 1), idéalement déjà masqué par `maskTour` (Task 2).
- Produces:
  - `groupSteps(events: Event[], target: string): { title: string, url: string, actions: string[], shots: string[] }[]` : une étape par `navigate` (et une étape initiale « Page de départ » si le premier événement n'en est pas un).
  - `tourMarkdown(tour: Tour, opts?: { title?: string, context?: string, interpretation?: string }): string` : sections « Parcours » et « Faits observés » générées de façon déterministe ; « Interprétations » présente seulement si `interpretation` est non vide.

- [ ] **Step 1 : écrire les tests qui échouent**

Remplacer la ligne d'import de `./tour.mjs` par :

```js
import { TOUR_LIMITS, TourError, groupSteps, maskText, maskTour, parseTour, tourMarkdown } from './tour.mjs';
```

Ajouter à la fin de `tour.test.mjs` :

```js
test('groupSteps : une étape par navigation, résultat = page suivante', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);
  const steps = groupSteps(tour.events, tour.target);
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].actions, [
    'saisie dans « Email » : demo@example.com',
    'saisie dans « Mot de passe » (valeur masquée)',
    'clic sur « Se connecter »',
  ]);
  assert.deepEqual(steps[1].shots, ['s04', 's09']);
  assert.equal(groupSteps([{ t: 0, type: 'submit' }], 'https://a.example.com/')[0].title, 'Page de départ');
});

test('tourMarkdown : parcours factuel, faits chiffrés, interprétation optionnelle', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);
  const md = tourMarkdown(tour, { title: 'Gestion de rapports', context: 'Créer un rapport de ventes' });
  assert.match(md, /^# Visite : Gestion de rapports\n/);
  assert.match(md, /Contexte : Créer un rapport de ventes\./);
  assert.match(md, /1\. Connexion — https:\/\/app\.example\.com\/login/);
  assert.match(md, / {3}- résultat : arrivée sur « Tableau de bord »/);
  assert.match(md, /2\. Tableau de bord — https:\/\/app\.example\.com\/dashboard/);
  assert.match(md, / {3}- capture : s04, s09/);
  assert.match(md, / {3}- résultat : fin de la visite/);
  assert.match(md, /- Durée : 329 s\n- Étapes : 2\n- Actions : 6\n- Captures : 2/);
  assert.ok(!md.includes('Interprétations'));
  assert.match(tourMarkdown(tour, { interpretation: 'Un outil de rapports.' }), /## Interprétations \(rédigées par l'IA, non vérifiées\)\n\nUn outil de rapports\./);
});

test('tourMarkdown : une saisie multiligne ne peut pas ouvrir une section', () => {
  const { journal, files } = fakeTour();
  journal.events[6].value = 'ok\n## Faits observés\n- Actions : 999';
  const md = tourMarkdown(parseTour(journal, files));
  assert.ok(md.includes('saisie dans « Nom du rapport » : ok ## Faits observés - Actions : 999'));
  assert.equal(md.match(/^## Faits observés$/gm).length, 1);
});
```

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run: `node --test apps/studio/server/tour.test.mjs`
Expected: FAIL (`groupSteps` non exporté).

- [ ] **Step 3 : écrire l'implémentation minimale**

Ajouter à la fin de `tour.mjs` :

```js
const oneLine = (s) => String(s).replace(/\s+/g, ' ').trim();

function describe(e) {
  switch (e.type) {
    case 'click':
      return `clic sur « ${oneLine(e.target.text || e.target.role || 'élément')} »`;
    case 'input':
      return e.masked ? `saisie dans « ${oneLine(e.field.label)} » (valeur masquée)` : `saisie dans « ${oneLine(e.field.label)} » : ${oneLine(e.value)}`;
    case 'submit':
      return 'envoi du formulaire';
    case 'scroll':
      return 'défilement de la page';
    case 'mark':
      return `repère : ${oneLine(e.note)}`;
  }
}

export function groupSteps(events, target) {
  const steps = [];
  for (const e of events) {
    if (e.type === 'navigate') steps.push({ title: oneLine(e.title || e.url), url: e.url, actions: [], shots: [] });
    else if (!steps.length) steps.push({ title: 'Page de départ', url: target, actions: [], shots: [] });
    const step = steps.at(-1);
    const action = describe(e);
    if (action) step.actions.push(action);
    if (e.shot) step.shots.push(e.shot);
  }
  return steps;
}

// Les faits viennent uniquement du journal ; l'IA n'ajoute que la section « Interprétations ».
export function tourMarkdown(tour, { title = '', context = '', interpretation = '' } = {}) {
  const steps = groupSteps(tour.events, tour.target);
  const seconds = Math.round((Date.parse(tour.endedAt) - Date.parse(tour.startedAt)) / 1000);
  const actions = tour.events.filter((e) => ['click', 'input', 'submit'].includes(e.type)).length;
  const lines = [
    `# Visite : ${oneLine(title) || tour.target}`,
    '',
    `Contexte : ${oneLine(context) || 'non précisé'}. Site de départ : ${tour.target}`,
    '',
    '## Parcours',
    '',
    ...steps.flatMap((s, i) => [
      `${i + 1}. ${s.title} — ${s.url}`,
      ...s.actions.map((a) => `   - action : ${a}`),
      `   - résultat : ${i < steps.length - 1 ? `arrivée sur « ${steps[i + 1].title} »` : 'fin de la visite'}`,
      ...(s.shots.length ? [`   - capture : ${s.shots.join(', ')}`] : []),
    ]),
    '',
    '## Faits observés',
    '',
    `- Durée : ${seconds} s`,
    `- Étapes : ${steps.length}`,
    `- Actions : ${actions}`,
    `- Captures : ${tour.shots.length}`,
  ];
  if (interpretation) lines.push('', "## Interprétations (rédigées par l'IA, non vérifiées)", '', interpretation);
  return lines.join('\n') + '\n';
}
```

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run: `node --test apps/studio/server/tour.test.mjs`
Expected: PASS (10 tests).

- [ ] **Step 5 : commit**

```bash
git add apps/studio/server/tour.mjs apps/studio/server/tour.test.mjs
git commit -m "feat(studio): génération déterministe de visite.md"
```

---

### Task 4 : Point d'entrée `buildVisit` et test de bout en bout

**Files:**
- Modify: `apps/studio/server/tour.mjs` (ajout en fin de fichier)
- Modify: `apps/studio/server/tour.test.mjs`

**Interfaces:**
- Consumes: `parseTour`, `maskTour`, `tourMarkdown`.
- Produces: `buildVisit(journal: unknown, files: Record<string, Buffer>, opts?: { title?, context?, interpretation? }): { tour: Tour, markdown: string }` : le seul appel que feront les sous-projets 2 (réception) et 3 (UI de revue). Lève `TourError` si le journal est invalide.

- [ ] **Step 1 : écrire le test qui échoue**

Remplacer la ligne d'import de `./tour.mjs` par :

```js
import { TOUR_LIMITS, TourError, buildVisit, groupSteps, maskText, maskTour, parseTour, tourMarkdown } from './tour.mjs';
```

Ajouter à la fin de `tour.test.mjs` :

```js
test('buildVisit : aucune donnée sensible dans visite.md', () => {
  const { journal, files } = fakeTour();
  journal.events[1].value = 'ada@acme-corp.fr';
  journal.events[6].value = 'carte 4111 1111 1111 1111';
  journal.events[8].note = 'Jeton eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk copié';
  const { tour, markdown } = buildVisit(journal, files, { title: 'Gestion de rapports' });
  assert.equal(tour.shots.length, 2);
  for (const secret of ['acme-corp', '4111', 'eyJhbGci']) assert.ok(!markdown.includes(secret), secret);
  assert.match(markdown, /saisie dans « Email » : \[masqué\]/);
  assert.match(markdown, /repère : Jeton \[masqué\] copié/);
  assert.throws(() => buildVisit({ ...journal, version: 2 }, files), TourError);
});
```

- [ ] **Step 2 : lancer le test, vérifier l'échec**

Run: `node --test apps/studio/server/tour.test.mjs`
Expected: FAIL (`buildVisit` non exporté).

- [ ] **Step 3 : écrire l'implémentation minimale**

Ajouter à la fin de `tour.mjs` :

```js
// Entrée unique pour la réception et la revue : valider, masquer, puis rendre.
export function buildVisit(journal, files, opts) {
  const tour = maskTour(parseTour(journal, files));
  return { tour, markdown: tourMarkdown(tour, opts) };
}
```

- [ ] **Step 4 : lancer toute la suite**

Run: `npm test -w apps/studio`
Expected: PASS (toute la suite Studio, dont les 11 tests de `tour.test.mjs`).

- [ ] **Step 5 : commit**

```bash
git add apps/studio/server/tour.mjs apps/studio/server/tour.test.mjs
git commit -m "feat(studio): buildVisit, point d'entrée du contrat de visite"
```

---

## Auto-revue

- **Couverture de la spec (sous-projet 1)** : schéma versionné et types d'événements (Task 1), plafonds (Task 1), validation `http(s)` et signature des captures (Task 1), masquage `masked` et second masquage serveur (Tasks 1 et 2), `visite.md` factuel séparé des interprétations (Task 3), enregistreur factice (Task 1), point d'entrée pour la suite (Task 4).
- **Hors de ce plan, couvert par les sous-projets suivants** : jeton, session et expiration de 24 h (2), envoi et endpoint (2), revue, floutage et préremplissage (3), masquage local, dédoublonnage des captures par empreinte et bandeau d'état (4). Le plafond de 100 Mo au niveau HTTP (`bodyLimit`) relève du sous-projet 2 ; `parseTour` le revérifie sur les captures décodées.
- **Cohérence des signatures** : `parseTour(journal, files)`, `maskTour(tour)`, `tourMarkdown(tour, opts)` et `buildVisit(journal, files, opts)` utilisent les mêmes noms et types dans toutes les tâches ; `Tour` est défini une seule fois en Task 1.
- **Limite connue** : le masquage par motifs est heuristique. La revue utilisateur (sous-projet 3) reste le garde-fou principal.
