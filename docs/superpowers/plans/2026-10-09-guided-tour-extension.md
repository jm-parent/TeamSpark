# Visite guidée — sous-projet 4 : l'extension Chrome/Edge — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Fournir l'extension (Manifest V3, `apps/extension`) qui enregistre une visite guidée sur le poste de l'utilisateur et l'envoie à Studio : détection par la page, fenêtre de contrôle avec consentement, journal d'actions avec masquage local, captures par partage d'onglet, envoi avec le jeton de la session.

**Architecture :** Toute la logique testable vit dans des modules JavaScript purs (`protocol`, `masking`, `journal`, `capture`, `session`, `upload`, `manifest`), testés avec `node --test` **contre les vrais modules de Studio** : le journal produit est validé par `parseTour`, les messages par `parseExtMessage`, l'envoi par les vraies routes Hono. Le code qui touche `chrome.*` et le DOM est une fine couche de colle : `relay.js` (script de contenu sur les origines de Studio, pont `postMessage` ↔ extension), `background.js` (service worker sans état, ouvre la fenêtre de contrôle), `controller.html`/`controller.js` (fenêtre de contrôle : consentement, partage d'onglet, captures, envoi) et `recorder.js` (script de contenu injecté seulement sur l'origine cible, dans l'onglet ouvert par l'extension). La fenêtre de contrôle reste ouverte pendant la visite : elle porte l'état en mémoire (pas de dépendance à la durée de vie du service worker). `esbuild` assemble les scripts classiques ; `tsc --checkJs` avec `@types/chrome` vérifie les appels `chrome.*` que les tests ne peuvent pas exécuter.

**Tech Stack :** JavaScript ES2022 (ESM, `node:test`), Manifest V3, `esbuild`, `typescript` et `@types/chrome` (outils de développement). Studio est inchangé, sauf la copie du `package.json` de l'extension dans le Dockerfile.

Spec : [docs/superpowers/specs/2026-10-09-guided-tour-design.md](../specs/2026-10-09-guided-tour-design.md) (sections « Extension » et « Protocole page ↔ extension »). Plans précédents (fusionnés dans `main`) : [1](2026-10-09-guided-tour-contract.md), [2](2026-10-09-guided-tour-reception.md), [3a](2026-10-09-guided-tour-analysis.md), [3b](2026-10-09-guided-tour-frontend.md), [3c](2026-10-09-guided-tour-review.md).

## Global Constraints

- Journal versionné `version: 1` et envoi `PUT /ext/tours/:id` (`multipart/form-data` : champ `journal` et un fichier par capture nommé comme `shots[].file`) avec `Authorization: Bearer <jeton>` : exactement le contrat des plans 1 et 2.
- Plafonds : 30 minutes (arrêt automatique à 29 min 30), 5 000 événements, 60 captures de 2 Mo au plus (PNG ou JPEG), valeurs de 500 caractères.
- Masquage **dans l'extension** avant tout stockage ou envoi : mots de passe, champs à autocomplétion sensible, champs dont le nom ou le libellé évoque un secret ou un paiement, champs fichier ; un champ masqué porte `masked: true` et aucune `value`.
- Jamais d'`activeTab`, de `<all_urls>` à l'installation, de `tabs`, de cookies ni de `webRequest`. Permissions : `scripting`, `storage` ; `host_permissions` = origines de Studio ; accès au site cible demandé à l'exécution par un clic de l'utilisateur (`optional_host_permissions` http(s), une seule origine accordée).
- Le jeton et l'identifiant de session ne sont conservés que dans `chrome.storage.session` (inaccessible aux scripts de contenu) ; le script de contenu de Studio ne les voit jamais.
- Protocole page ↔ extension identique à `apps/studio/web/src/tourBridge.ts` : messages `window.postMessage` même fenêtre et même origine, `pong` annoncé spontanément au chargement, `error` envoyé quand l'extension refuse ou échoue.
- Captures par partage d'onglet (`getDisplayMedia`) depuis la fenêtre de contrôle : aucune insertion dans la page visitée, donc rien sur les captures ; JPEG qualité 0,85 puis 0,6 ; dédoublonnage par miniature 16×16 en niveaux de gris ; 600 ms au moins entre deux captures, 900 ms d'attente après une navigation, un clic ou un envoi de formulaire.
- Le script d'enregistrement ne s'exécute que dans l'onglet ouvert par l'extension, que sur l'origine cible, et seulement entre le début du partage et l'arrêt ; les iframes ne sont pas lues ; le script enregistré est retiré à l'arrêt, à l'annulation et à la fermeture de la fenêtre de contrôle.
- Un événement dont l'URL n'est pas `http(s)` est abandonné côté extension (le serveur refuserait tout le journal).
- Textes d'interface en français, apostrophe courbe `’` dans les libellés.
- Origines de Studio fixées à la construction : variable `STUDIO_ORIGINS` (liste séparée par des virgules, défaut `http://localhost:5173,http://localhost:3001`).
- Les tests d'extension s'exécutent avec `npm test -w apps/extension` ; `npm run build -w apps/extension` produit `apps/extension/dist/` ; `npm run typecheck -w apps/extension` vérifie la colle. Les suites existantes (`npm test -w apps/studio`) restent vertes.

## Structure des fichiers

| Fichier | Rôle |
|---|---|
| `apps/extension/package.json`, `tsconfig.json` | Espace de travail, scripts, vérification de types de la colle |
| `apps/extension/src/protocol.js` | `isHttpUrl`, `parseStudioMessage`, `pageMessage`, `originPattern` |
| `apps/extension/src/masking.js` | `isSensitiveField`, `recordedInput` |
| `apps/extension/src/journal.js` | Journal en mémoire : `normalizeEvent`, `createJournal`, `addEvent`, `addShot`, `finalize`, plafonds |
| `apps/extension/src/capture.js` | `CAPTURE`, `captureDelay`, `isDuplicate`, `CaptureScheduler` |
| `apps/extension/src/session.js` | `RecordingSession` : événements → journal et captures |
| `apps/extension/src/upload.js` | `buildForm`, `uploadVisit` |
| `apps/extension/src/manifest.js` | `buildManifest`, `parseOrigins` |
| `apps/extension/src/relay.js`, `background.js`, `recorder.js`, `controller.js`, `controller.html` | Colle navigateur |
| `apps/extension/scripts/build.mjs` | Assemblage avec `esbuild` dans `dist/` |
| `apps/extension/test/*.test.mjs`, `test/clock.mjs` | Tests et horloge factice |
| `apps/studio/Dockerfile`, `package.json` (racine), `README.md` | Copie du `package.json` de l'extension, scripts, documentation |
| `docs/superpowers/specs/2026-10-09-guided-tour-design.md` | Déjà mis à jour : section « Extension » |

---

### Task 1 : Espace de travail, protocole et masquage

**Files:**
- Create: `apps/extension/package.json`
- Create: `apps/extension/src/protocol.js`, `apps/extension/src/masking.js`
- Create: `apps/extension/test/protocol.test.mjs`, `apps/extension/test/masking.test.mjs`
- Modify: `apps/studio/Dockerfile` (une ligne `COPY`), `package.json` à la racine (deux scripts), `package-lock.json` (par `npm install`)

**Interfaces:**
- Produces (`protocol.js`) :
  - `isHttpUrl(v): boolean`.
  - `parseStudioMessage(data): { type: 'ping' } | { type: 'cancel' } | { type: 'start', id, token, url } | undefined` : n'accepte que `{ source: 'teamspark-studio', … }` ; `id` : `[\w-]{1,64}` ; `token` : exactement 43 caractères `[\w-]` ; `url` : `http(s)`, 2 000 caractères au plus ; champs inconnus abandonnés.
  - `pageMessage(m): object | undefined` : construit `{ source: 'teamspark-ext', type, … }` pour `pong` (`version` 20 caractères au plus), `started`, `state` (`recording`, `events`, `shots` entiers de 0 à 1 000 000, sinon 0), `uploaded`, `error` (`message` 300 caractères au plus) ; `undefined` pour tout autre type.
  - `originPattern(url): string` : `https://app.example.com/*` pour toute URL de cette origine ; lève si l'URL est invalide.
- Produces (`masking.js`) :
  - `isSensitiveField({ type, autocomplete, name, id, label, hint }): boolean`.
  - `recordedInput(field, value, max = 500): { masked: true } | { value: string }`.

- [ ] **Step 1 : créer l'espace de travail**

Créer `apps/extension/package.json` :

```json
{
  "name": "teamspark-extension",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "build": "node scripts/build.mjs",
    "test": "node --test test/*.test.mjs",
    "typecheck": "tsc --noEmit -p ."
  }
}
```

Ajouter dans le `package.json` de la racine, dans `scripts`, après `studio:build` (sans oublier la virgule) :

```json
    "extension:build": "npm run build -w apps/extension",
    "extension:test": "npm test -w apps/extension"
```

Dans `apps/studio/Dockerfile`, ajouter après la ligne `COPY apps/studio/package.json apps/studio/` :

```dockerfile
COPY apps/extension/package.json apps/extension/
```

Installer les outils de développement (met aussi à jour `package-lock.json`) :

Run: `npm install -D esbuild typescript @types/chrome -w apps/extension`
Expected: installation réussie ; `apps/extension/package.json` gagne un bloc `devDependencies`.

Run: `npm ci`
Expected: réussi (le verrou est cohérent avec les espaces de travail).

- [ ] **Step 2 : écrire les tests qui échouent**

```js
// apps/extension/test/protocol.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseExtMessage } from '../../studio/web/src/tourBridge.ts';
import { isHttpUrl, originPattern, pageMessage, parseStudioMessage } from '../src/protocol.js';

const TOKEN = 'a'.repeat(43);
const studio = (m) => ({ source: 'teamspark-studio', ...m });

test('isHttpUrl : seulement http et https', () => {
  assert.ok(isHttpUrl('https://app.example.com/x'));
  assert.ok(isHttpUrl('http://localhost:3000'));
  for (const bad of ['', 'app.example.com', 'ftp://x', 'javascript:alert(1)', 'about:blank', 'chrome-error://chromewebdata/']) assert.equal(isHttpUrl(bad), false);
});

test('parseStudioMessage : ping, cancel et start valides, champs inconnus abandonnés', () => {
  assert.deepEqual(parseStudioMessage(studio({ type: 'ping', extra: 1 })), { type: 'ping' });
  assert.deepEqual(parseStudioMessage(studio({ type: 'cancel' })), { type: 'cancel' });
  assert.deepEqual(
    parseStudioMessage(studio({ type: 'start', id: 'b3b8f1c2-1111-4222-8333-444455556666', token: TOKEN, url: 'https://app.example.com/', extra: 'x' })),
    { type: 'start', id: 'b3b8f1c2-1111-4222-8333-444455556666', token: TOKEN, url: 'https://app.example.com/' },
  );
});

test('parseStudioMessage : tout le reste est refusé', () => {
  const ok = { type: 'start', id: 'abc', token: TOKEN, url: 'https://app.example.com/' };
  for (const bad of [
    null, undefined, 'x', 5, [], {},
    { type: 'ping' },
    { source: 'teamspark-ext', type: 'ping' },
    studio({ type: 'inconnu' }),
    studio({ ...ok, token: 'court' }),
    studio({ ...ok, token: 'a'.repeat(44) }),
    studio({ ...ok, token: undefined }),
    studio({ ...ok, id: 'a b' }),
    studio({ ...ok, id: 'x'.repeat(65) }),
    studio({ ...ok, url: 'ftp://x/y' }),
    studio({ ...ok, url: `https://a.example.com/${'x'.repeat(2000)}` }),
  ]) {
    assert.equal(parseStudioMessage(bad), undefined);
  }
});

test('pageMessage : chaque message est accepté tel quel par parseExtMessage de Studio', () => {
  for (const m of [
    { type: 'pong', version: '0.1.0' },
    { type: 'started' },
    { type: 'state', recording: true, events: 3, shots: 1 },
    { type: 'uploaded' },
    { type: 'error', message: 'Refusé' },
  ]) {
    assert.deepEqual(parseExtMessage(pageMessage(m)), m);
  }
  assert.equal(pageMessage({ type: 'start' }), undefined);
  assert.equal(pageMessage(undefined), undefined);
  assert.deepEqual(parseExtMessage(pageMessage({ type: 'state', recording: 'oui', events: -5, shots: 1.5 })), { type: 'state', recording: false, events: 0, shots: 0 });
  assert.equal(pageMessage({ type: 'error', message: 'x'.repeat(900) }).message.length, 300);
});

test('originPattern : une origine, sans chemin ni paramètres', () => {
  assert.equal(originPattern('https://app.example.com/dashboard?x=1#y'), 'https://app.example.com/*');
  assert.equal(originPattern('http://localhost:3000/a'), 'http://localhost:3000/*');
  assert.throws(() => originPattern('pas une url'));
});
```

```js
// apps/extension/test/masking.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSensitiveField, recordedInput } from '../src/masking.js';

test('champs sensibles : type, autocomplete, nom ou libellé', () => {
  for (const field of [
    { type: 'password' },
    { type: 'file' },
    { type: 'text', autocomplete: 'one-time-code' },
    { type: 'text', autocomplete: 'cc-number' },
    { type: 'text', name: 'user_password_confirm' },
    { type: 'text', label: 'Mot de passe' },
    { type: 'text', label: 'Code PIN' },
    { type: 'text', id: 'apiKey' },
    { type: 'text', name: 'iban' },
  ]) {
    assert.equal(isSensitiveField(field), true, JSON.stringify(field));
  }
  for (const field of [{ type: 'text', name: 'email', label: 'Email' }, { type: 'text', label: 'Nom du rapport' }, { type: 'search', name: 'q' }, {}]) {
    assert.equal(isSensitiveField(field), false, JSON.stringify(field));
  }
});

test('recordedInput : valeur tronquée, jamais celle d\'un champ sensible', () => {
  assert.deepEqual(recordedInput({ type: 'password' }, 'secret'), { masked: true });
  assert.deepEqual(recordedInput({ type: 'text', label: 'Nom' }, 'Ventes T3'), { value: 'Ventes T3' });
  assert.equal(recordedInput({ type: 'text' }, 'x'.repeat(900)).value.length, 500);
  assert.deepEqual(recordedInput({ type: 'text' }, undefined), { value: '' });
});
```

- [ ] **Step 3 : lancer les tests, vérifier l'échec**

Run: `npm test -w apps/extension`
Expected: FAIL avec `Cannot find module '../src/protocol.js'`.

- [ ] **Step 4 : écrire l'implémentation**

```js
// apps/extension/src/protocol.js
const MAX_URL = 2000;

export const isHttpUrl = (v) => {
  try {
    const p = new URL(v).protocol;
    return p === 'http:' || p === 'https:';
  } catch {
    return false;
  }
};

// Ce que la page de Studio envoie : toujours non fiable, on ne garde que des champs bornés.
export function parseStudioMessage(data) {
  if (!data || typeof data !== 'object' || data.source !== 'teamspark-studio') return undefined;
  switch (data.type) {
    case 'ping':
      return { type: 'ping' };
    case 'cancel':
      return { type: 'cancel' };
    case 'start': {
      const { id, token, url } = data;
      if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return undefined;
      if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return undefined;
      if (typeof url !== 'string' || url.length > MAX_URL || !isHttpUrl(url)) return undefined;
      return { type: 'start', id, token, url };
    }
    default:
      return undefined;
  }
}

const count = (v) => (Number.isInteger(v) && v >= 0 && v <= 1_000_000 ? v : 0);

// Ce que l'extension envoie à la page de Studio (voir apps/studio/web/src/tourBridge.ts).
export function pageMessage(m) {
  const base = { source: 'teamspark-ext' };
  switch (m?.type) {
    case 'pong':
      return { ...base, type: 'pong', version: String(m.version ?? '').slice(0, 20) };
    case 'started':
    case 'uploaded':
      return { ...base, type: m.type };
    case 'state':
      return { ...base, type: 'state', recording: m.recording === true, events: count(m.events), shots: count(m.shots) };
    case 'error':
      return { ...base, type: 'error', message: String(m.message ?? '').slice(0, 300) };
    default:
      return undefined;
  }
}

export const originPattern = (url) => `${new URL(url).origin}/*`;
```

```js
// apps/extension/src/masking.js
const SENSITIVE_TYPES = new Set(['password', 'file']);
const SENSITIVE_AUTOCOMPLETE = /\b(current-password|new-password|one-time-code|cc-[a-z-]+|account-number|card-number)\b/i;
// ponytail: heuristique par mots-clés, elle masque parfois trop (« passenger ») : mieux vaut cela que l'inverse.
const SENSITIVE_NAME = /pass(word|wd)?|pwd|secret|token|otp|2fa|mfa|cvv|cvc|iban|\bbic\b|card|ssn|credit|\bpin\b|api[-_ ]?key/i;

// Un champ sensible n'envoie jamais sa valeur hors de la page.
export function isSensitiveField({ type = '', autocomplete = '', name = '', id = '', label = '' } = {}) {
  if (SENSITIVE_TYPES.has(String(type).toLowerCase())) return true;
  if (SENSITIVE_AUTOCOMPLETE.test(autocomplete)) return true;
  return SENSITIVE_NAME.test(`${name} ${id} ${label}`);
}

export function recordedInput(field, value, max = 500) {
  return isSensitiveField(field) ? { masked: true } : { value: String(value ?? '').slice(0, max) };
}
```

- [ ] **Step 5 : lancer les tests et la suite de Studio**

Run: `npm test -w apps/extension`
Expected: PASS (6 tests).

Run: `npm test -w apps/studio`
Expected: PASS (le front et le serveur de Studio ne sont pas touchés).

- [ ] **Step 6 : commit**

```bash
git add apps/extension package.json package-lock.json apps/studio/Dockerfile
git commit -m "feat(extension): espace de travail, protocole et masquage"
```

---

### Task 2 : Journal, envoi et manifeste

**Files:**
- Create: `apps/extension/src/journal.js`, `upload.js`, `manifest.js`
- Create: `apps/extension/test/journal.test.mjs`, `upload.test.mjs`, `manifest.test.mjs`

**Interfaces:**
- Consumes: `isHttpUrl` (Task 1) ; `parseTour` de `apps/studio/server/tour.mjs`, `createTourStore` de `tours.mjs` et `mountTourRoutes` de `tour-routes.mjs` (tests seulement).
- Produces (`journal.js`) :
  - `LIMITS = { durationMs: 1_800_000, events: 5000, shots: 60 }`.
  - `normalizeEvent(raw): event | undefined` : types `navigate`, `click`, `input`, `submit`, `scroll`, `mark` ; chaînes bornées (200 caractères pour les libellés, 500 pour les valeurs et notes, 2 000 pour les URL) ; un `navigate` dont l'URL n'est pas `http(s)` est abandonné, l'URL d'un `click` est omise si elle n'est pas `http(s)` ; un `input` garde `masked: true` ou une `value`.
  - `createJournal(target, now)`, `elapsed(j, now)`, `isFull(j, now)`.
  - `addEvent(j, event, now): event | undefined` : ajoute avec `t` = ms écoulées, jamais décroissant ; `undefined` si les plafonds sont atteints.
  - `addShot(j, { url, ext, data }, now): string | undefined` : identifiant `s01`, `s02`… ; l'ajoute au dernier événement s'il n'a pas de capture ; `undefined` au-delà de 60.
  - `finalize(j, now): { journal, files }` : `journal` au format de l'API (`version: 1`, dates ISO, `endedAt` borné à 30 minutes), `files` = `[{ name: 's01.jpg', data }]`.
- Produces (`upload.js`) : `buildForm(journal, files): FormData` ; `uploadVisit(studioOrigin, id, token, journal, files, fetchImpl = fetch): Promise<void>` (lève une `Error` au message affichable si la réponse n'est pas `ok`).
- Produces (`manifest.js`) : `parseOrigins(value): string[]` ; `buildManifest({ origins, version }): object` (Manifest V3, voir Global Constraints).

- [ ] **Step 1 : écrire les tests qui échouent**

```js
// apps/extension/test/journal.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildVisit, parseTour } from '../../studio/server/tour.mjs';
import { LIMITS, addEvent, addShot, createJournal, finalize, normalizeEvent } from '../src/journal.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const T0 = 1_000_000;
const asFiles = (files) => Object.fromEntries(files.map((f) => [f.name, f.data]));

test('normalizeEvent : types connus, champs bornés, URL http(s) obligatoire', () => {
  assert.deepEqual(normalizeEvent({ type: 'navigate', url: 'https://a.example.com/x', title: 'T'.repeat(300), extra: 1 }), { type: 'navigate', url: 'https://a.example.com/x', title: 'T'.repeat(200) });
  assert.equal(normalizeEvent({ type: 'navigate', url: 'about:blank' }), undefined);
  assert.deepEqual(normalizeEvent({ type: 'click', target: { role: 'button', text: 'OK' }, url: 'chrome-error://x' }), { type: 'click', target: { role: 'button', text: 'OK' } });
  assert.deepEqual(normalizeEvent({ type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true, value: 'secret' }), { type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true });
  assert.deepEqual(normalizeEvent({ type: 'input', field: { label: 'Nom', kind: 'text' }, value: 'v'.repeat(900) }).value.length, 500);
  assert.deepEqual(normalizeEvent({ type: 'mark', note: 'Rapport créé' }), { type: 'mark', note: 'Rapport créé' });
  assert.deepEqual(normalizeEvent({ type: 'submit' }), { type: 'submit' });
  for (const bad of [null, undefined, 'x', {}, { type: 'hover' }]) assert.equal(normalizeEvent(bad), undefined);
});

test('addEvent : horodatages jamais décroissants, plafonds respectés', () => {
  const j = createJournal('https://a.example.com/', T0);
  assert.equal(addEvent(j, { type: 'submit' }, T0 + 5000).t, 5000);
  assert.equal(addEvent(j, { type: 'submit' }, T0 + 4000).t, 5000);
  const full = createJournal('https://a.example.com/', T0);
  for (let i = 0; i < LIMITS.events; i++) assert.ok(addEvent(full, { type: 'scroll' }, T0 + i));
  assert.equal(addEvent(full, { type: 'scroll' }, T0 + LIMITS.events), undefined);
  const late = createJournal('https://a.example.com/', T0);
  assert.equal(addEvent(late, { type: 'scroll' }, T0 + LIMITS.durationMs), undefined);
});

test('addShot : identifiants séquentiels, rattachés au dernier événement, 60 au plus', () => {
  const j = createJournal('https://a.example.com/', T0);
  addEvent(j, { type: 'navigate', url: 'https://a.example.com/', title: '' }, T0);
  assert.equal(addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: JPEG }, T0 + 900), 's01');
  assert.equal(j.events[0].shot, 's01');
  assert.equal(addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: JPEG }, T0 + 1500), 's02');
  assert.equal(j.events[0].shot, 's01');
  for (let i = 2; i < LIMITS.shots; i++) addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: JPEG }, T0 + 2000);
  assert.equal(addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: JPEG }, T0 + 2000), undefined);
});

test('finalize : le journal est accepté par la validation du serveur', () => {
  const j = createJournal('https://app.example.com/', T0);
  addEvent(j, normalizeEvent({ type: 'navigate', url: 'https://app.example.com/login', title: 'Connexion' }), T0);
  addEvent(j, normalizeEvent({ type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true }), T0 + 4000);
  addEvent(j, normalizeEvent({ type: 'click', target: { role: 'button', text: 'Se connecter' }, url: 'https://app.example.com/login' }), T0 + 6000);
  addShot(j, { url: 'https://app.example.com/dashboard', ext: 'jpg', data: JPEG }, T0 + 8000);
  const { journal, files } = finalize(j, T0 + 20_000);
  assert.equal(journal.version, 1);
  assert.deepEqual(files.map((f) => f.name), ['s01.jpg']);
  const tour = parseTour(journal, asFiles(files));
  assert.equal(tour.events.length, 3);
  assert.equal(tour.shots.length, 1);
  assert.equal(tour.events[2].shot, 's01');
  assert.match(buildVisit(journal, asFiles(files)).markdown, /saisie dans « Mot de passe » \(valeur masquée\)/);
});

test('finalize : la fin est bornée à 30 minutes', () => {
  const j = createJournal('https://a.example.com/', T0);
  addEvent(j, { type: 'submit' }, T0 + 1000);
  const { journal } = finalize(j, T0 + 2 * LIMITS.durationMs);
  assert.equal(Date.parse(journal.endedAt) - Date.parse(journal.startedAt), LIMITS.durationMs);
  assert.doesNotThrow(() => parseTour(journal, {}));
});
```

```js
// apps/extension/test/upload.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Hono } from 'hono';
import { mountTourRoutes } from '../../studio/server/tour-routes.mjs';
import { createTourStore } from '../../studio/server/tours.mjs';
import { addEvent, addShot, createJournal, finalize, normalizeEvent } from '../src/journal.js';
import { buildForm, uploadVisit } from '../src/upload.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const T0 = 1_000_000;

function visit() {
  const j = createJournal('https://app.example.com/', T0);
  addEvent(j, normalizeEvent({ type: 'navigate', url: 'https://app.example.com/login', title: 'Connexion' }), T0);
  addShot(j, { url: 'https://app.example.com/login', ext: 'jpg', data: JPEG }, T0 + 900);
  return finalize(j, T0 + 5000);
}

test('buildForm : un champ journal et un fichier par capture, nommé comme dans le journal', async () => {
  const { journal, files } = visit();
  const form = buildForm(journal, files);
  assert.equal(JSON.parse(form.get('journal')).version, 1);
  const file = form.get(journal.shots[0].file);
  assert.ok(file instanceof Blob);
  assert.equal(file.size, JPEG.length);
});

test('uploadVisit : requête attendue et message d\'erreur du serveur', async () => {
  const { journal, files } = visit();
  let seen;
  const ok = async (url, init) => ((seen = { url, init }), new Response('{"ok":true}', { status: 200 }));
  await uploadVisit('https://studio.example.com', 'sess-1', 'tok', journal, files, ok);
  assert.equal(seen.url, 'https://studio.example.com/ext/tours/sess-1');
  assert.equal(seen.init.method, 'PUT');
  assert.equal(seen.init.headers.Authorization, 'Bearer tok');
  assert.ok(seen.init.body instanceof FormData);

  const refused = async () => new Response('{"error":"Journal illisible."}', { status: 400 });
  await assert.rejects(uploadVisit('https://s.example.com', 'a', 'b', journal, files, refused), /Journal illisible\./);
  const html = async () => new Response('<html>', { status: 502 });
  await assert.rejects(uploadVisit('https://s.example.com', 'a', 'b', journal, files, html), /502/);
});

test('uploadVisit : accepté par les vraies routes de Studio', async () => {
  const store = createTourStore({ root: mkdtempSync(join(tmpdir(), 'ext-upload-')) });
  const app = new Hono();
  app.use('/api/*', async (c, next) => (c.set('user', { id: 'u1' }), next()));
  mountTourRoutes(app, store, {});
  const { id, token } = store.create('u1', 'https://app.example.com');
  const { journal, files } = visit();
  await uploadVisit('http://studio.test', id, token, journal, files, (url, init) => app.request(new URL(url).pathname, init));
  assert.equal(store.get(id, 'u1').status, 'received');
  await assert.rejects(uploadVisit('http://studio.test', id, token, journal, files, (url, init) => app.request(new URL(url).pathname, init)), /invalide ou expirée/);
});
```

```js
// apps/extension/test/manifest.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildManifest, parseOrigins } from '../src/manifest.js';

test('buildManifest : permissions minimales et origines de Studio', () => {
  const m = buildManifest({ origins: ['https://studio.example.com/app', 'http://localhost:5173'], version: '0.1.0' });
  assert.equal(m.manifest_version, 3);
  assert.equal(m.version, '0.1.0');
  assert.deepEqual(m.permissions, ['scripting', 'storage']);
  assert.deepEqual(m.host_permissions, ['https://studio.example.com/*', 'http://localhost:5173/*']);
  assert.deepEqual(m.content_scripts, [{ matches: m.host_permissions, js: ['relay.js'], run_at: 'document_start' }]);
  assert.deepEqual(m.optional_host_permissions, ['http://*/*', 'https://*/*']);
  assert.equal(m.background.service_worker, 'background.js');
  for (const forbidden of ['activeTab', 'tabs', 'cookies', 'webRequest', '<all_urls>']) assert.ok(!m.permissions.includes(forbidden));
});

test('buildManifest : origines dédoublonnées, http(s) obligatoire, au moins une', () => {
  assert.deepEqual(buildManifest({ origins: ['https://a.example.com/x', 'https://a.example.com'], version: '1' }).host_permissions, ['https://a.example.com/*']);
  assert.throws(() => buildManifest({ origins: ['ftp://x'], version: '1' }), /invalide/);
  assert.throws(() => buildManifest({ origins: [], version: '1' }), /origine/);
});

test('parseOrigins : liste séparée par des virgules', () => {
  assert.deepEqual(parseOrigins(' https://a.example.com, ,http://localhost:5173 '), ['https://a.example.com', 'http://localhost:5173']);
  assert.deepEqual(parseOrigins(undefined), []);
});
```

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run: `npm test -w apps/extension`
Expected: FAIL (`Cannot find module '../src/journal.js'`).

- [ ] **Step 3 : écrire l'implémentation**

```js
// apps/extension/src/journal.js
import { isHttpUrl } from './protocol.js';

export const LIMITS = { durationMs: 30 * 60_000, events: 5000, shots: 60 };

const TYPES = new Set(['navigate', 'click', 'input', 'submit', 'scroll', 'mark']);
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

// Ce que le script d'enregistrement envoie est borné ici ; le serveur valide de nouveau, mais un seul événement refusé ferait refuser tout le journal.
export function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object' || !TYPES.has(raw.type)) return undefined;
  const e = { type: raw.type };
  if (raw.type === 'navigate') {
    if (!isHttpUrl(raw.url)) return undefined;
    e.url = text(raw.url, 2000);
    e.title = text(raw.title, 200);
  } else if (raw.type === 'click') {
    e.target = { role: text(raw.target?.role, 40), text: text(raw.target?.text, 200) };
    if (isHttpUrl(raw.url)) e.url = text(raw.url, 2000);
  } else if (raw.type === 'input') {
    e.field = { label: text(raw.field?.label, 200), kind: text(raw.field?.kind, 40) };
    if (raw.masked === true) e.masked = true;
    else e.value = text(raw.value, 500);
  } else if (raw.type === 'mark') {
    e.note = text(raw.note, 500);
  }
  return e;
}

export const createJournal = (target, now) => ({ target, startedAt: now, events: [], shots: [] });
export const elapsed = (j, now) => Math.max(0, now - j.startedAt);
export const isFull = (j, now) => j.events.length >= LIMITS.events || elapsed(j, now) >= LIMITS.durationMs;

export function addEvent(j, event, now) {
  if (isFull(j, now)) return undefined;
  const e = { ...event, t: Math.max(j.events.at(-1)?.t ?? 0, elapsed(j, now)) };
  j.events.push(e);
  return e;
}

export function addShot(j, { url, ext, data }, now) {
  if (j.shots.length >= LIMITS.shots || elapsed(j, now) > LIMITS.durationMs) return undefined;
  const id = `s${String(j.shots.length + 1).padStart(2, '0')}`;
  j.shots.push({ id, t: elapsed(j, now), url, file: `${id}.${ext}`, data });
  const last = j.events.at(-1);
  if (last && !last.shot) last.shot = id;
  return id;
}

export function finalize(j, now) {
  const end = Math.min(now, j.startedAt + LIMITS.durationMs);
  return {
    journal: {
      version: 1,
      startedAt: new Date(j.startedAt).toISOString(),
      endedAt: new Date(end).toISOString(),
      target: j.target,
      events: j.events,
      shots: j.shots.map(({ id, t, url, file }) => ({ id, t, url, file })),
    },
    files: j.shots.map((s) => ({ name: s.file, data: s.data })),
  };
}
```

```js
// apps/extension/src/upload.js
export function buildForm(journal, files) {
  const form = new FormData();
  form.set('journal', JSON.stringify(journal));
  for (const f of files) form.set(f.name, f.data instanceof Blob ? f.data : new Blob([f.data]), f.name);
  return form;
}

// Le jeton ne sert qu'à cette requête ; un journal refusé ne le consomme pas, on peut donc réessayer.
export async function uploadVisit(studioOrigin, id, token, journal, files, fetchImpl = fetch) {
  const r = await fetchImpl(`${studioOrigin}/ext/tours/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: buildForm(journal, files) });
  if (r.ok) return;
  const body = await r.json().catch(() => null);
  throw new Error(body?.error ?? `Envoi refusé (${r.status}).`);
}
```

```js
// apps/extension/src/manifest.js
export const parseOrigins = (value) =>
  String(value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export function buildManifest({ origins, version }) {
  const patterns = [
    ...new Set(
      origins.map((o) => {
        const u = new URL(o);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`Origine de Studio invalide : ${o}`);
        return `${u.origin}/*`;
      }),
    ),
  ];
  if (!patterns.length) throw new Error('Au moins une origine de Studio est nécessaire (STUDIO_ORIGINS).');
  return {
    manifest_version: 3,
    name: 'TeamSpark — visite guidée',
    version,
    description: 'Enregistre une visite guidée d’un site pour la présenter dans TeamSpark Studio.',
    permissions: ['scripting', 'storage'],
    host_permissions: patterns,
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    background: { service_worker: 'background.js' },
    content_scripts: [{ matches: patterns, js: ['relay.js'], run_at: 'document_start' }],
  };
}
```

- [ ] **Step 4 : lancer les tests**

Run: `npm test -w apps/extension`
Expected: PASS (tous les tests, 14 au total avec la Task 1).

- [ ] **Step 5 : commit**

```bash
git add apps/extension/src apps/extension/test
git commit -m "feat(extension): journal, envoi et manifeste"
```

---

### Task 3 : Captures et session d'enregistrement

**Files:**
- Create: `apps/extension/src/capture.js`, `apps/extension/src/session.js`
- Create: `apps/extension/test/clock.mjs`, `apps/extension/test/capture.test.mjs`, `apps/extension/test/session.test.mjs`

**Interfaces:**
- Consumes: `journal.js` (Task 2).
- Produces (`capture.js`) :
  - `CAPTURE = { minGapMs: 600, settleMs: 900, thumb: 16, similarBelow: 4 }`.
  - `captureDelay(event): number | undefined` : 900 pour `navigate`, `click` et `submit`, 0 pour `mark`, `undefined` sinon (pas de capture).
  - `isDuplicate(a, b, below?): boolean` : miniatures de même longueur dont l'écart moyen est inférieur au seuil.
  - `CaptureScheduler({ capture, minGapMs?, now?, setTimer?, clearTimer? })` : `request(delayMs)` (une nouvelle demande remplace la précédente), exécute `capture()` au plus une fois toutes les `minGapMs` (sinon reporte), `stop()`.
- Produces (`session.js`) : `RecordingSession({ target, grabFrame, notify?, now?, setTimer?, clearTimer? })` avec `onEvent(raw)`, `capture()`, `full`, `recording`, `journal` et `stop(): { journal, files }`. `grabFrame(): Promise<{ thumb: Uint8Array, data, ext } | undefined>`. `notify` reçoit `{ type: 'state', recording, events, shots }` à chaque changement.

- [ ] **Step 1 : écrire l'horloge factice et les tests qui échouent**

```js
// apps/extension/test/clock.mjs
// Horloge et minuteurs factices : `advance(ms)` déclenche, dans l'ordre, les minuteurs échus (y compris ceux créés par les rappels).
export function fakeClock(start = 1_000_000) {
  let t = start;
  const timers = [];
  return {
    now: () => t,
    setTimer(fn, ms) {
      const handle = { fn, at: t + ms };
      timers.push(handle);
      return handle;
    },
    clearTimer(handle) {
      const i = timers.indexOf(handle);
      if (i >= 0) timers.splice(i, 1);
    },
    advance(ms) {
      const target = t + ms;
      for (;;) {
        const next = timers.filter((x) => x.at <= target).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        timers.splice(timers.indexOf(next), 1);
        t = Math.max(t, next.at);
        next.fn();
      }
      t = target;
    },
  };
}
```

```js
// apps/extension/test/capture.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CaptureScheduler, captureDelay, isDuplicate } from '../src/capture.js';
import { fakeClock } from './clock.mjs';

const flat = (v) => new Uint8Array(256).fill(v);

test('captureDelay : navigation, clic et envoi après un délai, repère immédiat, saisie sans capture', () => {
  assert.equal(captureDelay({ type: 'navigate' }), 900);
  assert.equal(captureDelay({ type: 'click' }), 900);
  assert.equal(captureDelay({ type: 'submit' }), 900);
  assert.equal(captureDelay({ type: 'mark' }), 0);
  assert.equal(captureDelay({ type: 'input' }), undefined);
  assert.equal(captureDelay({ type: 'scroll' }), undefined);
});

test('isDuplicate : miniatures proches ou de tailles différentes', () => {
  assert.equal(isDuplicate(flat(10), flat(12)), true);
  assert.equal(isDuplicate(flat(10), flat(200)), false);
  assert.equal(isDuplicate(undefined, flat(10)), false);
  assert.equal(isDuplicate(flat(10), new Uint8Array(100)), false);
});

test('CaptureScheduler : les demandes rapprochées se fondent en une capture, écart minimal respecté', () => {
  const c = fakeClock(0);
  let captures = 0;
  const s = new CaptureScheduler({ capture: () => void captures++, now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer });
  s.request(900);
  c.advance(500);
  s.request(900);
  c.advance(400);
  assert.equal(captures, 0);
  c.advance(500);
  assert.equal(captures, 1);
  s.request(0);
  c.advance(1);
  assert.equal(captures, 1);
  c.advance(598);
  assert.equal(captures, 1);
  c.advance(1);
  assert.equal(captures, 2);
  s.stop();
  s.request(0);
  c.advance(5000);
  assert.equal(captures, 2);
});

test('CaptureScheduler : une capture qui échoue ne casse pas la suivante', async () => {
  const c = fakeClock(0);
  let calls = 0;
  const s = new CaptureScheduler({
    capture: async () => {
      calls++;
      throw new Error('boom');
    },
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
  });
  s.request(0);
  c.advance(1);
  await new Promise((r) => setImmediate(r));
  s.request(0);
  c.advance(700);
  assert.equal(calls, 2);
});
```

```js
// apps/extension/test/session.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildVisit, parseTour } from '../../studio/server/tour.mjs';
import { LIMITS } from '../src/journal.js';
import { RecordingSession } from '../src/session.js';
import { fakeClock } from './clock.mjs';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const flat = (v) => new Uint8Array(256).fill(v);
const frame = (v) => ({ thumb: flat(v), data: JPEG, ext: 'jpg' });
const tick = () => new Promise((r) => setImmediate(r));
const asFiles = (files) => Object.fromEntries(files.map((f) => [f.name, f.data]));

function setup(frames) {
  const c = fakeClock();
  const states = [];
  const queue = [...frames];
  let grabs = 0;
  const session = new RecordingSession({
    target: 'https://app.example.com/',
    grabFrame: async () => (grabs++, queue.shift()),
    notify: (m) => states.push(m),
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
  });
  return { c, session, states, grabs: () => grabs };
}

test('visite complète : événements, captures dédoublonnées, journal accepté par le serveur', async () => {
  const { c, session, states } = setup([frame(10), frame(10), frame(200)]);
  session.onEvent({ type: 'navigate', url: 'https://app.example.com/login', title: 'Connexion' });
  c.advance(900);
  await tick();
  c.advance(3000);
  session.onEvent({ type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true });
  session.onEvent({ type: 'click', target: { role: 'button', text: 'Se connecter' }, url: 'https://app.example.com/login' });
  c.advance(900);
  await tick();
  c.advance(3000);
  session.onEvent({ type: 'navigate', url: 'https://app.example.com/dashboard', title: 'Tableau de bord' });
  c.advance(900);
  await tick();
  session.onEvent({ type: 'mark', note: 'Rapport créé' });

  const { journal, files } = session.stop();
  assert.equal(journal.events.length, 5);
  assert.equal(journal.shots.length, 2);
  assert.equal(journal.shots[1].url, 'https://app.example.com/dashboard');
  const tour = parseTour(journal, asFiles(files));
  assert.equal(tour.shots.length, 2);
  assert.match(buildVisit(journal, asFiles(files)).markdown, /saisie dans « Mot de passe » \(valeur masquée\)/);
  assert.deepEqual(states.at(-1), { type: 'state', recording: true, events: 5, shots: 2 });
});

test('les saisies et les défilements ne déclenchent aucune capture', async () => {
  const { c, session, grabs } = setup([frame(10)]);
  session.onEvent({ type: 'input', field: { label: 'Nom', kind: 'text' }, value: 'Ventes' });
  session.onEvent({ type: 'scroll' });
  c.advance(5000);
  await tick();
  assert.equal(grabs(), 0);
});

test('événements invalides abandonnés, plafond de durée respecté, arrêt définitif', async () => {
  const { c, session } = setup([frame(10)]);
  session.onEvent({ type: 'navigate', url: 'about:blank' });
  session.onEvent({ type: 'hover' });
  assert.equal(session.journal.events.length, 0);
  session.onEvent({ type: 'submit' });
  assert.equal(session.full, false);
  c.advance(LIMITS.durationMs);
  assert.equal(session.full, true);
  session.onEvent({ type: 'submit' });
  assert.equal(session.journal.events.length, 1);
  session.stop();
  session.onEvent({ type: 'submit' });
  assert.equal(session.journal.events.length, 1);
  assert.equal(session.recording, false);
});

test('une capture qui arrive après l\'arrêt est ignorée', async () => {
  const c = fakeClock();
  let release;
  const session = new RecordingSession({
    target: 'https://app.example.com/',
    grabFrame: () => new Promise((r) => (release = r)),
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
  });
  session.onEvent({ type: 'navigate', url: 'https://app.example.com/', title: '' });
  c.advance(900);
  const { journal } = session.stop();
  release(frame(10));
  await tick();
  assert.equal(journal.shots.length, 0);
  assert.equal(session.journal.shots.length, 0);
});
```

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run: `npm test -w apps/extension`
Expected: FAIL (`Cannot find module '../src/capture.js'`).

- [ ] **Step 3 : écrire l'implémentation**

```js
// apps/extension/src/capture.js
export const CAPTURE = { minGapMs: 600, settleMs: 900, thumb: 16, similarBelow: 4 };

// Combien attendre avant de capturer après un événement ; undefined : pas de capture.
export function captureDelay(event) {
  switch (event.type) {
    case 'navigate':
    case 'click':
    case 'submit':
      return CAPTURE.settleMs;
    case 'mark':
      return 0;
    default:
      return undefined;
  }
}

// Miniatures en niveaux de gris : un écart moyen faible = même écran (le flux vidéo n'est jamais identique au pixel près).
export function isDuplicate(a, b, below = CAPTURE.similarBelow) {
  if (!a || !b || a.length !== b.length) return false;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length < below;
}

export class CaptureScheduler {
  constructor({ capture, minGapMs = CAPTURE.minGapMs, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    this.capture = capture;
    this.minGapMs = minGapMs;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.timer = undefined;
    this.last = -Infinity;
    this.stopped = false;
  }

  // Une nouvelle demande remplace la précédente : plusieurs événements rapprochés donnent une seule capture.
  request(delayMs) {
    if (this.stopped) return;
    this.clearTimer(this.timer);
    this.timer = this.setTimer(() => this.fire(), delayMs);
  }

  fire() {
    this.timer = undefined;
    const wait = this.last + this.minGapMs - this.now();
    if (wait > 0) return this.request(wait);
    this.last = this.now();
    return Promise.resolve(this.capture()).catch(() => {});
  }

  stop() {
    this.stopped = true;
    this.clearTimer(this.timer);
  }
}
```

```js
// apps/extension/src/session.js
import { CaptureScheduler, captureDelay, isDuplicate } from './capture.js';
import { addEvent, addShot, createJournal, finalize, isFull, normalizeEvent } from './journal.js';

// Une visite en cours : transforme les événements du script d'enregistrement en journal et en captures.
export class RecordingSession {
  constructor({ target, grabFrame, notify = () => {}, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    this.grabFrame = grabFrame;
    this.notify = notify;
    this.now = now;
    this.journal = createJournal(target, now());
    this.recording = true;
    this.lastUrl = target;
    this.lastThumb = undefined;
    this.scheduler = new CaptureScheduler({ capture: () => this.capture(), now, setTimer, clearTimer });
  }

  get full() {
    return isFull(this.journal, this.now());
  }

  onEvent(raw) {
    if (!this.recording) return;
    const event = normalizeEvent(raw);
    if (!event) return;
    const added = addEvent(this.journal, event, this.now());
    if (!added) return;
    if (added.type === 'navigate') this.lastUrl = added.url;
    this.report();
    const delay = captureDelay(added);
    if (delay !== undefined) this.scheduler.request(delay);
  }

  async capture() {
    if (!this.recording) return;
    const frame = await this.grabFrame();
    if (!frame || !this.recording || isDuplicate(this.lastThumb, frame.thumb)) return;
    if (!addShot(this.journal, { url: this.lastUrl, ext: frame.ext, data: frame.data }, this.now())) return;
    this.lastThumb = frame.thumb;
    this.report();
  }

  report() {
    this.notify({ type: 'state', recording: this.recording, events: this.journal.events.length, shots: this.journal.shots.length });
  }

  stop() {
    this.recording = false;
    this.scheduler.stop();
    return finalize(this.journal, this.now());
  }
}
```

- [ ] **Step 4 : lancer les tests**

Run: `npm test -w apps/extension`
Expected: PASS (tous les tests, 22 au total).

- [ ] **Step 5 : commit**

```bash
git add apps/extension/src apps/extension/test
git commit -m "feat(extension): captures et session d'enregistrement"
```

---

### Task 4 : Assemblage, relais, service worker et vérification de types

**Files:**
- Create: `apps/extension/scripts/build.mjs`, `apps/extension/tsconfig.json`
- Create: `apps/extension/src/relay.js`, `apps/extension/src/background.js`

**Interfaces:**
- Consumes: `parseStudioMessage`, `pageMessage` (Task 1), `buildManifest`, `parseOrigins` (Task 2).
- Produces :
  - `npm run build -w apps/extension` : `apps/extension/dist/` avec `manifest.json` (origines de `STUDIO_ORIGINS`, version du `package.json`), `relay.js` et `background.js` (scripts classiques assemblés par `esbuild`). Les entrées `recorder.js` et `controller.js` et la copie de `controller.html` sont ajoutées en Task 5.
  - `relay.js` : annonce `pong` au chargement, répond à `ping`, transmet `start` et `cancel` à l'extension, affiche dans la page les messages `{ type: 'to-page', message }` reçus de l'extension (via `pageMessage`).
  - `background.js` : sur `start` (message du relais, onglet de Studio identifié par `sender.tab.id`) mémorise `pending` dans `chrome.storage.session` et ouvre la fenêtre de contrôle (`controller.html`, type `popup`) ; refuse s'il y en a déjà une ; sur `cancel` demande l'annulation à la fenêtre de contrôle ; nettoie (`pending`, `controllerWindowId`, script `ts-recorder`) quand la fenêtre se ferme ou au démarrage du navigateur.

- [ ] **Step 1 : écrire la vérification de types et le script d'assemblage**

```json
// apps/extension/tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowJs": true,
    "checkJs": true,
    "noEmit": true,
    "strict": false,
    "skipLibCheck": true,
    "types": ["chrome"]
  },
  "include": ["src"]
}
```

```js
// apps/extension/scripts/build.mjs
import { build } from 'esbuild';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildManifest, parseOrigins } from '../src/manifest.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const origins = parseOrigins(process.env.STUDIO_ORIGINS ?? 'http://localhost:5173,http://localhost:3001');
const { version } = JSON.parse(readFileSync(`${root}package.json`, 'utf8'));
const manifest = buildManifest({ origins, version }); // lève avant d'écrire quoi que ce soit si une origine est invalide

rmSync(`${root}dist`, { recursive: true, force: true });
mkdirSync(`${root}dist`, { recursive: true });

// Scripts classiques (les scripts de contenu et le service worker n'acceptent pas les modules ES).
await build({
  absWorkingDir: root,
  entryPoints: ['src/relay.js', 'src/background.js'],
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  logLevel: 'info',
});

writeFileSync(`${root}dist/manifest.json`, JSON.stringify(manifest, null, 2));
console.log(`Extension construite dans apps/extension/dist (Studio : ${origins.join(', ')})`);
```

- [ ] **Step 2 : écrire le relais et le service worker**

```js
// apps/extension/src/relay.js
// @ts-check
// Script de contenu des pages de Studio : pont entre window.postMessage (page) et l'extension.
import { pageMessage, parseStudioMessage } from './protocol.js';

const version = chrome.runtime.getManifest().version;

const toPage = (message) => {
  const m = pageMessage(message);
  if (m) window.postMessage(m, location.origin);
};

// Annonce spontanée : la page peut avoir fini de charger avant l'injection.
toPage({ type: 'pong', version });

addEventListener('message', (e) => {
  if (e.source !== window || e.origin !== location.origin) return;
  const m = parseStudioMessage(e.data);
  if (!m) return;
  if (m.type === 'ping') toPage({ type: 'pong', version });
  else chrome.runtime.sendMessage(m).catch(() => toPage({ type: 'error', message: 'L’extension ne répond pas : rechargez-la puis réessayez.' }));
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'to-page') toPage(msg.message);
});
```

```js
// apps/extension/src/background.js
// @ts-check
// Service worker sans état : il ouvre la fenêtre de contrôle et nettoie. Toute la visite vit dans la fenêtre de contrôle.
import { parseStudioMessage } from './protocol.js';

const RECORDER_ID = 'ts-recorder';

const toStudio = (tabId, message) => chrome.tabs.sendMessage(tabId, { type: 'to-page', message }).catch(() => {});

async function cleanup() {
  await chrome.storage.session.remove(['pending', 'controllerWindowId']);
  await chrome.scripting.unregisterContentScripts({ ids: [RECORDER_ID] }).catch(() => {});
}

async function start(m, sender) {
  const studioTabId = sender.tab.id;
  const { controllerWindowId } = await chrome.storage.session.get('controllerWindowId');
  if (controllerWindowId !== undefined) {
    const alive = await chrome.windows.get(controllerWindowId).then(() => true, () => false);
    if (alive) return void toStudio(studioTabId, { type: 'error', message: 'Une visite est déjà en cours : terminez-la ou annulez-la dans la fenêtre TeamSpark.' });
  }
  const studioOrigin = sender.origin ?? new URL(sender.url).origin;
  await chrome.storage.session.set({ pending: { id: m.id, token: m.token, url: m.url, studioTabId, studioOrigin } });
  const win = await chrome.windows.create({ url: chrome.runtime.getURL('controller.html'), type: 'popup', width: 460, height: 440 });
  await chrome.storage.session.set({ controllerWindowId: win?.id });
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== chrome.runtime.id || !sender.tab?.id) return;
  const m = parseStudioMessage({ source: 'teamspark-studio', ...msg });
  if (m?.type === 'start') void start(m, sender);
  else if (m?.type === 'cancel') chrome.runtime.sendMessage({ type: 'controller:cancel' }).catch(() => {});
});

chrome.windows.onRemoved.addListener(async (windowId) => {
  const { controllerWindowId } = await chrome.storage.session.get('controllerWindowId');
  if (windowId === controllerWindowId) await cleanup();
});

chrome.runtime.onStartup.addListener(cleanup);
chrome.runtime.onInstalled.addListener(cleanup);
```

- [ ] **Step 3 : vérifier la construction et les types**

Run: `npm run typecheck -w apps/extension`
Expected: aucune erreur. Si `tsc` signale un défaut de typage dans la colle (`@types/chrome`), appliquer le correctif minimal et le noter dans le rapport ; ne pas assouplir `tsconfig.json`.

Run: `npm run build -w apps/extension`
Expected: `dist/` contient `manifest.json`, `relay.js` et `background.js`.

Run: `$env:STUDIO_ORIGINS='ftp://x'; npm run build -w apps/extension; Remove-Item Env:STUDIO_ORIGINS`
Expected: échec avec `Origine de Studio invalide : ftp://x` (et `dist/` non modifié).

Run: `npm test -w apps/extension` puis `npm test -w apps/studio`
Expected: PASS.

- [ ] **Step 4 : commit**

```bash
git add apps/extension/scripts apps/extension/tsconfig.json apps/extension/src/relay.js apps/extension/src/background.js
git commit -m "feat(extension): assemblage, relais de la page Studio et service worker"
```

---

### Task 5 : Script d'enregistrement, fenêtre de contrôle et documentation

**Files:**
- Create: `apps/extension/src/recorder.js`, `apps/extension/src/controller.js`, `apps/extension/src/controller.html`
- Modify: `apps/extension/scripts/build.mjs` (entrées et copie de la page)
- Modify: `README.md` (section ajoutée)

**Interfaces:**
- Consumes: `RecordingSession` (Task 3), `uploadVisit` et `LIMITS` (Task 2), `originPattern` (Task 1), `recordedInput` (Task 1), le service worker et le relais (Task 4).
- Produces :
  - Messages internes : `{ type: 'rec:hello' }` (le script d'enregistrement demande s'il doit enregistrer ; réponse `{ record: boolean }`), `{ type: 'rec:event', event }` (script → fenêtre de contrôle), `{ type: 'rec:start' }` (fenêtre de contrôle → script, au début du partage), `{ type: 'controller:cancel' }` (service worker → fenêtre de contrôle).
  - Fenêtre de contrôle : étape 1 « Autoriser et ouvrir le site » (demande de permission pour l'origine cible, enregistrement du script `ts-recorder`, ouverture du site dans une nouvelle fenêtre), étape 2 « Partager l'onglet » (`getDisplayMedia`, début de l'enregistrement, message `started` à Studio), puis compteurs, « Poser un repère », « Arrêter et envoyer », « Annuler ». L'arrêt (bouton, fin du partage ou 29 min 30) retire le script, envoie la visite (`uploaded`) ou affiche l'erreur avec « Réessayer l'envoi ».

- [ ] **Step 1 : écrire le script d'enregistrement**

```js
// apps/extension/src/recorder.js
// @ts-check
// Script de contenu injecté (enregistrement dynamique) sur l'origine cible, dans l'onglet ouvert par l'extension seulement.
import { recordedInput } from './masking.js';

const send = (event) => chrome.runtime.sendMessage({ type: 'rec:event', event }).catch(() => {});

let active = false;
let lastHref = '';
let lastScroll = 0;

const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function roleOf(el) {
  const explicit = el.getAttribute('role');
  if (explicit) return explicit;
  switch (el.tagName) {
    case 'A':
      return 'link';
    case 'BUTTON':
    case 'SUMMARY':
      return 'button';
    case 'SELECT':
      return 'combobox';
    case 'INPUT':
      return ['submit', 'button', 'reset'].includes(el.type) ? 'button' : el.type === 'checkbox' || el.type === 'radio' ? el.type : 'textbox';
    default:
      return el.tagName.toLowerCase();
  }
}

const nameOf = (el) => clean(el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('title') || el.querySelector?.('img[alt]')?.getAttribute('alt') || '', 80);
const labelOf = (el) => clean(el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || el.id || '', 200);
const hintOf = (el) => clean([...(el.labels ?? [])].map((l) => l.innerText).concat(el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.getAttribute('title')).join(' '), 400);
const fieldInfo = (el) => ({ type: el.type ?? '', autocomplete: el.autocomplete ?? '', name: el.name ?? '', id: el.id ?? '', label: labelOf(el), hint: hintOf(el) });

function valueOf(el) {
  if (el.type === 'checkbox' || el.type === 'radio') return el.checked ? 'coché' : 'décoché';
  if (el.tagName === 'SELECT') return el.selectedOptions?.[0]?.text ?? el.value;
  return el.value;
}

const CLICKABLE = 'a,button,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],input[type=submit],input[type=button],input[type=checkbox],input[type=radio],label';
const TYPING = 'input:not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio]):not([type=reset]),textarea,select';

function onClick(e) {
  if (!active || !(e.target instanceof Element) || e.target.matches(TYPING)) return;
  const el = e.target.closest(CLICKABLE) ?? e.target;
  send({ type: 'click', target: { role: roleOf(el), text: nameOf(el) }, url: location.href });
}

// La valeur finale d'un champ est enregistrée à `change` (sortie du champ), pas à chaque frappe ; les champs sensibles n'envoient jamais leur valeur.
function onChange(e) {
  const el = e.target;
  if (!active || !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return;
  const field = fieldInfo(el);
  send({ type: 'input', field: { label: field.label, kind: field.type || el.tagName.toLowerCase() }, ...recordedInput(field, valueOf(el)) });
}

function onSubmit() {
  if (active) send({ type: 'submit' });
}

function onScroll() {
  const now = Date.now();
  if (!active || now - lastScroll < 3000) return;
  lastScroll = now;
  send({ type: 'scroll' });
}

function reportNavigation() {
  lastHref = location.href;
  send({ type: 'navigate', url: location.href, title: document.title });
}

function begin() {
  active = true;
  reportNavigation();
}

addEventListener('click', onClick, true);
addEventListener('change', onChange, true);
addEventListener('submit', onSubmit, true);
addEventListener('scroll', onScroll, { capture: true, passive: true });
// Navigation dans une application monopage : l'URL change sans rechargement.
setInterval(() => {
  if (active && location.href !== lastHref) setTimeout(reportNavigation, 300);
}, 500);

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'rec:start') begin();
});

chrome.runtime
  .sendMessage({ type: 'rec:hello' })
  .then(async (r) => {
    if (!r?.record) return;
    if (document.readyState === 'loading') await new Promise((res) => addEventListener('DOMContentLoaded', res, { once: true }));
    begin();
  })
  .catch(() => {});
```

- [ ] **Step 2 : écrire la fenêtre de contrôle**

```html
<!-- apps/extension/src/controller.html -->
<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <title>TeamSpark — visite guidée</title>
    <style>
      body { margin: 16px; font: 14px system-ui, sans-serif; color: #000038; }
      h1 { margin: 0 0 8px; font-size: 16px; }
      button { margin: 4px 6px 4px 0; padding: 8px 12px; cursor: pointer; }
      #counts { font-weight: 600; }
      #error { color: #b00020; }
      #video { position: fixed; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
    </style>
  </head>
  <body>
    <h1>Visite guidée TeamSpark</h1>
    <p id="site"></p>
    <p id="status" role="status"></p>
    <p id="counts"></p>
    <div id="actions"></div>
    <p id="error" role="alert"></p>
    <video id="video" muted playsinline></video>
    <script src="controller.js"></script>
  </body>
</html>
```

```js
// apps/extension/src/controller.js
// @ts-check
// Fenêtre de contrôle : consentement, partage d'onglet, captures, envoi. Elle reste ouverte pendant la visite et porte tout l'état.
import { CAPTURE } from './capture.js';
import { LIMITS } from './journal.js';
import { originPattern } from './protocol.js';
import { RecordingSession } from './session.js';
import { uploadVisit } from './upload.js';

const RECORDER_ID = 'ts-recorder';
const $ = (id) => document.getElementById(id);
const video = /** @type {HTMLVideoElement} */ ($('video'));

let pending;
let targetTabId;
let session;
let stream;
let result;
let finished = false;
let stopTimer;
let lastReport = 0;

const toStudio = (message) => (pending ? chrome.tabs.sendMessage(pending.studioTabId, { type: 'to-page', message }).catch(() => {}) : undefined);
const unregister = () => chrome.scripting.unregisterContentScripts({ ids: [RECORDER_ID] }).catch(() => {});

function show(status, buttons = [], error = '') {
  $('status').textContent = status;
  $('error').textContent = error;
  const actions = $('actions');
  actions.replaceChildren(
    ...buttons.map(([label, handler]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', () => void handler());
      return b;
    }),
  );
}

function fail(message) {
  void toStudio({ type: 'error', message });
  show('La visite ne peut pas continuer.', [['Fermer', () => window.close()]], message);
}

async function boot() {
  ({ pending } = await chrome.storage.session.get('pending'));
  if (!pending) return show('Aucune visite à démarrer. Relancez-la depuis TeamSpark Studio.', [['Fermer', () => window.close()]]);
  $('site').textContent = `Site : ${pending.url}`;
  show('Étape 1 sur 2 : autorisez TeamSpark à enregistrer votre navigation sur ce site. Les mots de passe et les champs sensibles ne sont jamais enregistrés.', [
    ['Autoriser et ouvrir le site', authorize],
    ['Annuler', cancel],
  ]);
}

async function authorize() {
  const pattern = originPattern(pending.url);
  if (!(await chrome.permissions.request({ origins: [pattern] }))) return fail('Accès au site refusé : la visite ne peut pas être enregistrée.');
  await unregister();
  await chrome.scripting.registerContentScripts([{ id: RECORDER_ID, matches: [pattern], js: ['recorder.js'], runAt: 'document_start', persistAcrossSessions: false }]);
  const win = await chrome.windows.create({ url: pending.url, type: 'normal', focused: true });
  targetTabId = win?.tabs?.[0]?.id ?? (await chrome.tabs.query({ windowId: win?.id }))[0]?.id;
  show('Étape 2 sur 2 : revenez ici, cliquez sur « Partager l’onglet » puis choisissez l’onglet du site dans la liste « Onglet Chrome ». L’enregistrement démarre aussitôt ; gardez cette fenêtre ouverte.', [
    ['Partager l’onglet', share],
    ['Annuler', cancel],
  ]);
}

async function grabFrame() {
  if (!video.videoWidth) return undefined;
  const w = Math.min(video.videoWidth, 1600);
  const h = Math.round((video.videoHeight * w) / video.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(video, 0, 0, w, h);
  const n = CAPTURE.thumb;
  const small = document.createElement('canvas');
  small.width = n;
  small.height = n;
  const sg = small.getContext('2d', { willReadFrequently: true });
  sg.drawImage(canvas, 0, 0, n, n);
  const px = sg.getImageData(0, 0, n, n).data;
  const thumb = new Uint8Array(n * n);
  for (let i = 0; i < thumb.length; i++) thumb[i] = Math.round(0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]);
  for (const quality of [0.85, 0.6]) {
    const data = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (data && data.size <= 1_900_000) return { thumb, data, ext: 'jpg' };
  }
  return undefined;
}

function report(m) {
  $('counts').textContent = `${m.events} actions, ${m.shots} captures`;
  const now = Date.now();
  if (now - lastReport < 500) return;
  lastReport = now;
  void toStudio(m);
}

async function share() {
  try {
    const options = /** @type {any} */ ({ video: { displaySurface: 'browser' }, audio: false, selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude' });
    stream = await navigator.mediaDevices.getDisplayMedia(options);
  } catch {
    return fail('Partage de l’onglet refusé : la visite ne peut pas être enregistrée.');
  }
  stream.getVideoTracks()[0].addEventListener('ended', () => void finish());
  video.srcObject = stream;
  await video.play();
  session = new RecordingSession({ target: pending.url, grabFrame, notify: report });
  stopTimer = setTimeout(() => void finish(), LIMITS.durationMs - 30_000);
  void toStudio({ type: 'started' });
  if (targetTabId !== undefined) chrome.tabs.sendMessage(targetTabId, { type: 'rec:start' }).catch(() => {});
  show('Enregistrement en cours : connectez-vous et naviguez normalement dans l’onglet du site.', [
    ['Poser un repère', () => session.onEvent({ type: 'mark', note: 'Repère' })],
    ['Arrêter et envoyer', finish],
    ['Annuler', cancel],
  ]);
}

async function finish() {
  if (finished || !session) return;
  finished = true;
  clearTimeout(stopTimer);
  stream?.getTracks().forEach((t) => t.stop());
  await unregister();
  result = session.stop();
  if (!result.journal.events.length) return fail('Aucune action n’a été enregistrée : recommencez la visite.');
  await send();
}

async function send() {
  show('Envoi de la visite à Studio…');
  try {
    await uploadVisit(pending.studioOrigin, pending.id, pending.token, result.journal, result.files);
  } catch (err) {
    void toStudio({ type: 'error', message: err.message });
    return show('L’envoi a échoué.', [['Réessayer l’envoi', send], ['Annuler', cancel]], err.message);
  }
  void toStudio({ type: 'uploaded' });
  await chrome.storage.session.remove('pending');
  show('Visite envoyée à Studio. Cette fenêtre va se fermer.');
  setTimeout(() => window.close(), 2500);
}

async function cancel() {
  finished = true;
  clearTimeout(stopTimer);
  session?.stop();
  stream?.getTracks().forEach((t) => t.stop());
  await unregister();
  void toStudio({ type: 'error', message: 'Visite annulée depuis l’extension.' });
  window.close();
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'controller:cancel') void cancel();
  else if (msg?.type === 'rec:hello') sendResponse({ record: !!session?.recording && sender.tab?.id === targetTabId });
  else if (msg?.type === 'rec:event' && session && sender.tab?.id === targetTabId) session.onEvent(msg.event);
});

void boot();
```

Dans `apps/extension/scripts/build.mjs`, remplacer `entryPoints: ['src/relay.js', 'src/background.js'],` par `entryPoints: ['src/relay.js', 'src/background.js', 'src/recorder.js', 'src/controller.js'],`, ajouter `copyFileSync` à l'import de `node:fs` et, juste avant la ligne `writeFileSync(…manifest.json…)`, ajouter :

```js
copyFileSync(`${root}src/controller.html`, `${root}dist/controller.html`);
```

- [ ] **Step 3 : documentation**

Dans `README.md`, ajouter une section `## Extension « Je vous montre »` après la section sur le parcours PowerPoint de « Studio de création » ou juste avant « ## Applications » (au choix, en gardant le style des autres sections), contenant :
- un paragraphe : `apps/extension` enregistre une visite guidée (extension Chrome/Edge, Manifest V3) et l'envoie à Studio ; mots de passe et champs sensibles jamais enregistrés ; les captures passent par le partage d'onglet de Chrome ;
- les commandes :

```sh
STUDIO_ORIGINS=https://studio.exemple.com npm run extension:build
npm run extension:test
```

(sous PowerShell : `$env:STUDIO_ORIGINS='…'` puis `npm run extension:build`) ; défaut `http://localhost:5173,http://localhost:3001` pour le développement ;
- le chargement : Chrome ou Edge → `chrome://extensions` → mode développeur → « Charger l'extension non empaquetée » → dossier `apps/extension/dist` ; après modification, reconstruire puis recharger l'extension.

- [ ] **Step 4 : vérifier la construction et les types**

Run: `npm run typecheck -w apps/extension`
Expected: aucune erreur (même consigne qu'en Task 4 : correctif minimal, sans assouplir `tsconfig.json`).

Run: `npm run build -w apps/extension`
Expected: `dist/` contient `manifest.json`, `relay.js`, `background.js`, `recorder.js`, `controller.js` et `controller.html`.

Run: `npm test -w apps/extension` et `npm test -w apps/studio`
Expected: PASS.

- [ ] **Step 5 : vérification manuelle (à faire par une personne, hors agent)**

L'agent ne peut pas piloter un vrai navigateur ni la connexion GitHub de Studio. Avec Studio lancé en développement (`npm run studio:dev`) et l'extension chargée depuis `apps/extension/dist` :
1. Dans la page Studio, étape « Visite » : le message devient « Extension TeamSpark détectée (version 0.1.0) » sans recharger.
2. Saisir l'adresse d'un site de démonstration, « Démarrer la visite » : une petite fenêtre « Visite guidée TeamSpark » s'ouvre ; « Autoriser et ouvrir le site » affiche l'invite de permission de Chrome pour cette seule origine, puis ouvre le site dans une nouvelle fenêtre.
3. « Partager l'onglet » ouvre le sélecteur de Chrome ; choisir l'onglet du site : Studio affiche « … actions et … captures enregistrées ».
4. Se connecter sur le site de démonstration, naviguer, remplir un formulaire, poser un repère : les compteurs de la fenêtre de contrôle augmentent.
5. « Arrêter et envoyer » : la fenêtre affiche « Visite envoyée » ; Studio passe à l'analyse puis à la revue ; les mots de passe n'apparaissent pas dans « Document transmis à la génération » (case « Masquer » absente pour eux, ligne « valeur masquée »), les captures ne montrent ni la fenêtre de contrôle ni l'invite de partage.
6. Refuser la permission ou le partage : Studio affiche le message d'erreur correspondant au lieu d'attendre indéfiniment.
7. Fermer la fenêtre de contrôle pendant l'enregistrement : le script d'enregistrement est retiré (vérifier dans `chrome://extensions`, « Service worker », que `chrome.scripting.getRegisteredContentScripts()` renvoie une liste vide).

- [ ] **Step 6 : commit**

```bash
git add apps/extension/src apps/extension/scripts README.md
git commit -m "feat(extension): enregistrement, fenêtre de contrôle et documentation"
```

---

## Auto-revue

- **Couverture de la spec (extension)** : détection et protocole (Tasks 1 et 4), consentement et permission à l'exécution (Task 5), masquage local avant envoi (Tasks 1 et 5), plafonds de durée, d'événements et de captures (Tasks 2 et 3), captures dédoublonnées sans bandeau dans la page (Tasks 3 et 5), jeton gardé hors du script de contenu (Tasks 4 et 5), envoi `PUT /ext/tours/:id` accepté par les vraies routes (Task 2), nettoyage à la fermeture (Task 4).
- **Écarts assumés avec la spec** : les captures passent par le partage d'onglet (une boîte de dialogue Chrome par visite) car `captureVisibleTab` exigerait `<all_urls>` ou `activeTab`, révoqué à chaque navigation SSO ; pas de bandeau injecté dans la page, la fenêtre de contrôle et la barre de partage de Chrome servent d'indicateur ; l'envoi part de la fenêtre de contrôle (page d'extension) et non du service worker ; la spec est mise à jour dans le même commit que ce plan.
- **Cohérence des signatures** : `pageMessage` est vérifié contre `parseExtMessage` de Studio ; `parseStudioMessage` correspond à ce qu'envoie `tourBridge.ts` ; `finalize` est vérifié contre `parseTour` ; `uploadVisit` contre `mountTourRoutes` ; `RecordingSession` n'utilise que les exports de `journal.js` et `capture.js` ; `build.mjs` consomme `buildManifest` et `parseOrigins`.
- **Risques connus** : la colle `chrome.*` et le DOM ne sont pas exécutés par les tests (typage vérifié par `tsc` et `@types/chrome`, essai manuel en Task 5) ; le comportement exact de `getDisplayMedia` (options `selfBrowserSurface`, `surfaceSwitching`) et le rythme des images d'un onglet masqué se jugeront à l'essai : la fenêtre de contrôle doit rester visible ; Edge n'a pas été essayé ; une visite qui traverse un SSO sur une autre origine n'enregistre rien tant qu'elle y reste (voulu : pas de saisie d'identifiants hors du site cible), l'enregistrement reprend au retour sur l'origine ; les iframes ne sont pas lues ; la distribution (package non listé, politique d'entreprise, version minimale vérifiée par l'API) reste à décider avec l'équipe qui valide les extensions.
