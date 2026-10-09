# Visite guidée — sous-projet 2 : réception côté Studio — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Permettre à Studio de créer une session de visite liée à un compte, de recevoir d'une extension (sans cookie, avec un jeton à usage unique) le journal et les captures d'une visite, de les valider avec `buildVisit`, et de les exposer au propriétaire pour la revue (sous-projet 3).

**Architecture :** `tours.mjs` est un magasin de sessions en mémoire (comme les jobs de `runner.mjs`), à horloge injectable, qui possède jetons, expiration, propriété et stockage disque des captures. `tour-routes.mjs` monte les routes HTTP sur une instance Hono ; les routes propriétaire vivent sous `/api/tours` (gardées par le cookie de `mountAuth`), la route d'envoi de l'extension sous `/ext/tours/:id` (hors `/api`, donc sans cookie, authentifiée par le seul jeton). `index.mjs` n'ajoute que le câblage.

**Tech Stack :** Node 24 (ESM, `node:test`, `node:crypto`), Hono (déjà installé), `tour.mjs` du sous-projet 1 (`buildVisit`, `TourError`, `TOUR_LIMITS`). Aucune dépendance nouvelle.

Spec : [docs/superpowers/specs/2026-10-09-guided-tour-design.md](../specs/2026-10-09-guided-tour-design.md). Sous-projet précédent : [plan 1](2026-10-09-guided-tour-contract.md) (fusionné dans `main`).

## Global Constraints

- Jeton à usage unique, lié à une session et à un compte, comparé en temps constant, invalidé après envoi ou expiration ; valide 60 minutes.
- Sessions supprimées 24 heures après leur création, avec leur dossier de captures.
- Plafonds du journal (déjà appliqués par `parseTour`) : 30 minutes, 5 000 événements, 60 captures de 2 Mo (PNG ou JPEG), valeurs de 500 caractères, 100 Mo au total.
- L'extension ne voit jamais le jeton GitHub ni le cookie Studio : la route d'envoi n'utilise aucun cookie.
- Studio n'ouvre jamais l'URL cible lui-même (pas de SSRF) : l'URL est seulement validée (`http(s)`, réduite à origine + chemin).
- Le journal, les captures et `visite.md` sont des données pour l'IA, jamais des instructions.
- Messages d'erreur en français, affichables à l'utilisateur.
- Décisions du plan, non écrites dans la spec : 3 sessions vivantes par compte au maximum ; erreur de jeton uniforme (`401`, même message) pour ne pas révéler l'existence d'une session ; un journal invalide ne consomme pas le jeton ; envoi en `multipart/form-data` avec un champ texte `journal` (2 Mo au plus, vérifié avant `JSON.parse`) et un champ fichier par capture, nommé exactement comme `shots[].file` ; sessions en mémoire (un redémarrage les perd, comme les jobs).
- Les tests s'exécutent avec `npm test -w apps/studio` ; un fichier seul avec `node --test apps/studio/server/<fichier>` depuis la racine du dépôt.

## Structure des fichiers

| Fichier | Rôle |
|---|---|
| `apps/studio/server/tours.mjs` (nouveau) | `TOUR_TTL`, `TourSessionError`, `createTourStore` : sessions, jetons, expiration, stockage des captures |
| `apps/studio/server/tours.test.mjs` (nouveau) | Tests du magasin, avec horloge injectée |
| `apps/studio/server/tour-routes.mjs` (nouveau) | `mountTourRoutes(app, store)` : routes propriétaire et route d'envoi de l'extension |
| `apps/studio/server/tour-routes.test.mjs` (nouveau) | Tests HTTP avec `app.request()` |
| `apps/studio/server/tour.mjs` | Exporte `httpUrl` (un mot) |
| `apps/studio/server/index.mjs` | Câblage : magasin, routes, balayage périodique |
| `docs/superpowers/specs/2026-10-09-guided-tour-design.md` | Déjà mis à jour : route d'envoi `PUT /ext/tours/:id` |

---

### Task 1 : Sessions, jetons et expiration (`createTourStore`, partie création)

**Files:**
- Create: `apps/studio/server/tours.mjs`
- Create: `apps/studio/server/tours.test.mjs`
- Modify: `apps/studio/server/tour.mjs` (`function httpUrl` devient `export function httpUrl`)

**Interfaces:**
- Consumes: `httpUrl(v, at): string` et `TourError` de `tour.mjs`.
- Produces:
  - `TOUR_TTL`: `{ tokenMs: 3_600_000, sessionMs: 86_400_000, maxPerOwner: 3 }`
  - `class TourSessionError extends Error` avec `status: number`
  - `createTourStore({ root: string, now?: () => number })` retourne :
    - `create(owner: string|number, url: string): { id, token, target, tokenExpiresAt }` : lève `TourError` si l'URL est invalide, `TourSessionError(…, 429)` si le compte a déjà 3 sessions vivantes. `token` est une chaîne `base64url` de 43 caractères, jamais conservée en clair.
    - `get(id, owner): { id, status: 'waiting', target, expiresAt } | undefined` : `undefined` si la session est inconnue, expirée ou d'un autre compte.
    - `discard(id, owner): boolean`
    - `sweep(): void` : supprime les sessions expirées et leur dossier.

- [ ] **Step 1 : écrire les tests qui échouent**

```js
// apps/studio/server/tours.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { TourError } from './tour.mjs';
import { TOUR_TTL, TourSessionError, createTourStore } from './tours.mjs';

const START = 1_000_000;
const setup = () => {
  const clock = { t: START };
  const root = mkdtempSync(join(tmpdir(), 'tours-'));
  return { clock, root, store: createTourStore({ root, now: () => clock.t }) };
};
const URL_OK = 'https://app.example.com';

test('create : session liée au compte, jeton opaque, URL réduite et http(s) obligatoire', () => {
  const { store } = setup();
  const t = store.create('u1', 'https://app.example.com/x?y=1');
  assert.match(t.token, /^[\w-]{43}$/);
  assert.equal(t.target, 'https://app.example.com/x');
  assert.equal(t.tokenExpiresAt, START + TOUR_TTL.tokenMs);
  assert.throws(() => store.create('u1', 'ftp://x'), TourError);
  assert.deepEqual(store.get(t.id, 'u1'), { id: t.id, status: 'waiting', target: 'https://app.example.com/x', expiresAt: START + TOUR_TTL.sessionMs });
  assert.equal(store.get(t.id, 'u2'), undefined);
  assert.equal(store.get('inconnue', 'u1'), undefined);
});

test('create : 3 sessions vivantes par compte au plus, libérées par discard ou par expiration', () => {
  const { store, clock } = setup();
  const ids = [1, 2, 3].map(() => store.create('u1', URL_OK).id);
  assert.throws(() => store.create('u1', URL_OK), (e) => e instanceof TourSessionError && e.status === 429);
  store.create('u2', URL_OK);
  assert.equal(store.discard(ids[0], 'u2'), false);
  assert.equal(store.discard(ids[0], 'u1'), true);
  assert.equal(store.get(ids[0], 'u1'), undefined);
  store.create('u1', URL_OK);
  clock.t += TOUR_TTL.sessionMs;
  assert.equal(store.get(ids[1], 'u1'), undefined);
  store.create('u1', URL_OK);
});

test('sweep : retire les sessions expirées et garde les autres', () => {
  const { store, clock } = setup();
  const old = store.create('u1', URL_OK);
  clock.t += TOUR_TTL.sessionMs - 1;
  const fresh = store.create('u1', URL_OK);
  clock.t += 1;
  store.sweep();
  assert.equal(store.get(old.id, 'u1'), undefined);
  assert.equal(store.get(fresh.id, 'u1')?.id, fresh.id);
});
```

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run: `node --test apps/studio/server/tours.test.mjs`
Expected: FAIL avec `Cannot find module './tours.mjs'`.

- [ ] **Step 3 : écrire l'implémentation minimale**

Dans `apps/studio/server/tour.mjs`, remplacer `function httpUrl(v, at) {` par `export function httpUrl(v, at) {`.

```js
// apps/studio/server/tours.mjs
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { httpUrl } from './tour.mjs';

export const TOUR_TTL = { tokenMs: 60 * 60_000, sessionMs: 24 * 3600_000, maxPerOwner: 3 };

export class TourSessionError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const sha = (s) => createHash('sha256').update(s).digest();

// Sessions en mémoire, comme les jobs du runner : un redémarrage du serveur les perd.
export function createTourStore({ root, now = Date.now }) {
  const sessions = new Map();
  const live = (s) => now() - s.createdAt < TOUR_TTL.sessionMs;
  const drop = (id) => {
    sessions.delete(id);
    rmSync(join(root, id), { recursive: true, force: true });
  };
  const view = (s) => ({ id: s.id, status: 'waiting', target: s.target, expiresAt: s.createdAt + TOUR_TTL.sessionMs });

  return {
    create(owner, url) {
      const target = httpUrl(url, 'URL du site');
      const open = [...sessions.values()].filter((s) => s.owner === owner && live(s)).length;
      if (open >= TOUR_TTL.maxPerOwner) throw new TourSessionError("Trop de visites en cours : abandonnez-en une avant d'en démarrer une autre.", 429);
      const token = randomBytes(32).toString('base64url');
      const s = { id: randomUUID(), owner, target, createdAt: now(), tokenHash: sha(token) };
      sessions.set(s.id, s);
      return { id: s.id, token, target, tokenExpiresAt: s.createdAt + TOUR_TTL.tokenMs };
    },

    get(id, owner) {
      const s = sessions.get(id);
      return s && s.owner === owner && live(s) ? view(s) : undefined;
    },

    discard(id, owner) {
      const s = sessions.get(id);
      if (!s || s.owner !== owner) return false;
      drop(id);
      return true;
    },

    sweep() {
      for (const [id, s] of sessions) if (!live(s)) drop(id);
    },
  };
}
```

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run: `node --test apps/studio/server/tours.test.mjs`
Expected: PASS (3 tests).

Run: `npm test -w apps/studio`
Expected: PASS (suite complète verte, sortie sans avertissement).

- [ ] **Step 5 : commit**

```bash
git add apps/studio/server/tours.mjs apps/studio/server/tours.test.mjs apps/studio/server/tour.mjs
git commit -m "feat(studio): sessions de visite guidée, jetons et expiration"
```

---

### Task 2 : Réception d'une visite (`canReceive`, `receive`, `shotFile`)

**Files:**
- Modify: `apps/studio/server/tours.mjs`
- Modify: `apps/studio/server/tours.test.mjs`

**Interfaces:**
- Consumes: `createTourStore`, `TOUR_TTL`, `TourSessionError` (Task 1) ; `buildVisit(journal, files): { tour, markdown }` et `TourError` de `tour.mjs`.
- Produces (ajoutés à l'objet retourné par `createTourStore`) :
  - `canReceive(id, token): boolean` : vrai si la session existe, est vivante, son jeton n'est ni utilisé ni expiré (60 min) et correspond (temps constant). Sert à refuser un envoi avant de lire son corps.
  - `receive(id, token, journal, files): View` : lève `TourSessionError(…, 401)` si `canReceive` est faux (message unique `Session de visite invalide ou expirée.`) ; lève `TourError` si le journal est invalide, sans consommer le jeton. Sinon écrit chaque capture dans `<root>/<id>/<shotId>.<ext>`, consomme le jeton et retourne la vue.
  - `View` d'une session reçue : `{ id, status: 'received', target, expiresAt, tour, markdown }` où `tour` est le `Tour` masqué de `buildVisit`, dont les `shots` n'ont plus de `buf` (`{ id, t, url, ext }`).
  - `shotFile(id, owner, shotId): { path: string, ext: 'png'|'jpg' } | undefined`.

- [ ] **Step 1 : écrire les tests qui échouent**

Remplacer les lignes d'import de `tours.test.mjs` par :

```js
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fakeTour } from './tour-fixture.mjs';
import { TourError } from './tour.mjs';
import { TOUR_TTL, TourSessionError, createTourStore } from './tours.mjs';
```

Ajouter à la fin de `tours.test.mjs` :

```js
const unauthorized = (e) => e instanceof TourSessionError && e.status === 401;

test('receive : visite validée et masquée, captures écrites, jeton consommé', () => {
  const { store, root } = setup();
  const { id, token } = store.create('u1', URL_OK);
  const { journal, files } = fakeTour();
  journal.events[1].value = 'ada@acme-corp.fr';

  const view = store.receive(id, token, journal, files);
  assert.equal(view.status, 'received');
  assert.ok(existsSync(join(root, id, 's04.png')));
  assert.ok(existsSync(join(root, id, 's09.png')));

  const got = store.get(id, 'u1');
  assert.equal(got.status, 'received');
  assert.match(got.markdown, /^# Visite : /);
  assert.ok(!got.markdown.includes('acme-corp'));
  assert.deepEqual(got.tour.shots.map((s) => [s.id, s.ext, 'buf' in s]), [['s04', 'png', false], ['s09', 'png', false]]);

  assert.throws(() => store.receive(id, token, journal, files), unauthorized);
  assert.equal(store.canReceive(id, token), false);
});

test('receive : mauvais jeton, jeton d\'une autre session, session inconnue ou jeton expiré → 401', () => {
  const { store, clock } = setup();
  const a = store.create('u1', URL_OK);
  const b = store.create('u1', URL_OK);
  const { journal, files } = fakeTour();
  assert.throws(() => store.receive(a.id, 'x'.repeat(43), journal, files), unauthorized);
  assert.throws(() => store.receive(a.id, b.token, journal, files), unauthorized);
  assert.throws(() => store.receive('inconnue', a.token, journal, files), unauthorized);
  assert.equal(store.canReceive(a.id, undefined), false);
  assert.equal(store.canReceive(a.id, a.token), true);
  clock.t += TOUR_TTL.tokenMs;
  assert.equal(store.canReceive(a.id, a.token), false);
  assert.throws(() => store.receive(a.id, a.token, journal, files), unauthorized);
});

test('receive : journal invalide → TourError et jeton non consommé', () => {
  const { store } = setup();
  const { id, token } = store.create('u1', URL_OK);
  const { journal, files } = fakeTour();
  assert.throws(() => store.receive(id, token, { ...journal, version: 2 }, files), TourError);
  assert.equal(store.get(id, 'u1').status, 'waiting');
  assert.equal(store.receive(id, token, journal, files).status, 'received');
});

test('shotFile : seulement pour le propriétaire et une capture connue ; sweep et discard suppriment le dossier', () => {
  const { store, root, clock } = setup();
  const { id, token } = store.create('u1', URL_OK);
  const { journal, files } = fakeTour();
  assert.equal(store.shotFile(id, 'u1', 's04'), undefined);
  store.receive(id, token, journal, files);
  const f = store.shotFile(id, 'u1', 's04');
  assert.deepEqual([f.ext, existsSync(f.path)], ['png', true]);
  assert.equal(store.shotFile(id, 'u2', 's04'), undefined);
  assert.equal(store.shotFile(id, 'u1', 'zzz'), undefined);
  assert.equal(store.shotFile(id, 'u1', '../s04'), undefined);

  clock.t += TOUR_TTL.sessionMs;
  store.sweep();
  assert.equal(existsSync(join(root, id)), false);

  const again = store.create('u1', URL_OK);
  store.receive(again.id, again.token, ...Object.values(fakeTour()));
  store.discard(again.id, 'u1');
  assert.equal(existsSync(join(root, again.id)), false);
});
```

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run: `node --test apps/studio/server/tours.test.mjs`
Expected: FAIL (`store.receive is not a function`).

- [ ] **Step 3 : écrire l'implémentation minimale**

Dans `tours.mjs`, remplacer les imports par :

```js
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildVisit, httpUrl } from './tour.mjs';
```

Remplacer la fonction `view` par :

```js
  const view = (s) => ({
    id: s.id,
    status: s.tour ? 'received' : 'waiting',
    target: s.target,
    expiresAt: s.createdAt + TOUR_TTL.sessionMs,
    ...(s.tour && { tour: s.tour, markdown: s.markdown }),
  });
  // Jeton absent après usage ; le temps constant porte sur les empreintes, de même longueur.
  const authorized = (id, token) => {
    const s = sessions.get(id);
    const ok = s && s.tokenHash && typeof token === 'string' && live(s) && now() - s.createdAt < TOUR_TTL.tokenMs && timingSafeEqual(s.tokenHash, sha(token));
    return ok ? s : undefined;
  };
```

Dans l'objet retourné, ajouter avant `get(id, owner)` :

```js
    canReceive: (id, token) => Boolean(authorized(id, token)),

    receive(id, token, journal, files) {
      const s = authorized(id, token);
      if (!s) throw new TourSessionError('Session de visite invalide ou expirée.', 401);
      const { tour, markdown } = buildVisit(journal, files); // TourError : le jeton reste utilisable
      const dir = join(root, id);
      mkdirSync(dir, { recursive: true });
      // ponytail: écritures synchrones (100 Mo au plus) ; passer à fs/promises si l'envoi bloque la boucle d'événements
      s.tour = { ...tour, shots: tour.shots.map(({ buf, ...meta }) => (writeFileSync(join(dir, `${meta.id}.${meta.ext}`), buf), meta)) };
      s.markdown = markdown;
      delete s.tokenHash;
      return view(s);
    },

    shotFile(id, owner, shotId) {
      const s = sessions.get(id);
      const shot = s && s.owner === owner && live(s) ? s.tour?.shots.find((x) => x.id === shotId) : undefined;
      return shot && { path: join(root, id, `${shot.id}.${shot.ext}`), ext: shot.ext };
    },

```

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run: `node --test apps/studio/server/tours.test.mjs`
Expected: PASS (7 tests).

Run: `npm test -w apps/studio`
Expected: PASS.

- [ ] **Step 5 : commit**

```bash
git add apps/studio/server/tours.mjs apps/studio/server/tours.test.mjs
git commit -m "feat(studio): réception et stockage d'une visite guidée"
```

---

### Task 3 : Routes HTTP et câblage (`mountTourRoutes`, `index.mjs`)

**Files:**
- Create: `apps/studio/server/tour-routes.mjs`
- Create: `apps/studio/server/tour-routes.test.mjs`
- Modify: `apps/studio/server/index.mjs` (imports, après `app.get('/api/me', …)`)

**Interfaces:**
- Consumes: le magasin de la Task 2 (`create`, `get`, `discard`, `canReceive`, `receive`, `shotFile`, `sweep`), `TourError` et `TOUR_LIMITS` de `tour.mjs`, `TourSessionError` de `tours.mjs`.
- Produces: `mountTourRoutes(app: Hono, store): void` avec les routes suivantes.
  - `POST /api/tours` (cookie ; corps JSON `{ url }`, 4 Ko au plus) → `201 { id, token, target, tokenExpiresAt }` ; `400` si l'URL est invalide ; `429` au-delà de 3 sessions.
  - `GET /api/tours/:id` (cookie) → `200` vue de session ; `404` si inconnue, expirée ou d'un autre compte.
  - `GET /api/tours/:id/shots/:shot` (cookie) → image (`image/png` ou `image/jpeg`, `nosniff`, `Content-Security-Policy: sandbox; default-src 'none'`) ; `404` sinon.
  - `DELETE /api/tours/:id` (cookie) → `200 { ok: true }` ou `404`.
  - `PUT /ext/tours/:id` (en-tête `Authorization: Bearer <jeton>`, `multipart/form-data` : champ texte `journal` et un champ fichier par capture, nommé comme `shots[].file`) → `200 { ok: true }` ; `401` si le jeton est absent, invalide ou expiré (vérifié avant de lire le corps) ; `400` si le journal est manquant, illisible, de plus de 2 Mo ou invalide ; `413` au-delà de 103 Mo.

- [ ] **Step 1 : écrire les tests qui échouent**

```js
// apps/studio/server/tour-routes.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Hono } from 'hono';
import { fakeTour } from './tour-fixture.mjs';
import { mountTourRoutes } from './tour-routes.mjs';
import { createTourStore } from './tours.mjs';

// La vraie garde (cookie GitHub) est celle de mountAuth ; ici le compte d'essai vient d'un en-tête.
function makeApp() {
  const app = new Hono();
  app.use('/api/*', async (c, next) => {
    c.set('user', { id: c.req.header('x-user') ?? 'u1' });
    await next();
  });
  mountTourRoutes(app, createTourStore({ root: mkdtempSync(join(tmpdir(), 'tour-routes-')) }));
  return app;
}

const json = (body) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const create = async (app) => (await app.request('/api/tours', json({ url: 'https://app.example.com' }))).json();

const upload = (app, id, token, journal, files = {}) => {
  const fd = new FormData();
  if (journal !== undefined) fd.append('journal', typeof journal === 'string' ? journal : JSON.stringify(journal));
  for (const [name, buf] of Object.entries(files)) fd.append(name, new Blob([buf]), name);
  return app.request(`/ext/tours/${id}`, { method: 'PUT', headers: token ? { authorization: `Bearer ${token}` } : {}, body: fd });
};

test('parcours complet : création, envoi par l\'extension, relecture, captures, suppression', async () => {
  const app = makeApp();
  const created = await app.request('/api/tours', json({ url: 'https://app.example.com' }));
  assert.equal(created.status, 201);
  const { id, token } = await created.json();

  const { journal, files } = fakeTour();
  const sent = await upload(app, id, token, journal, files);
  assert.equal(sent.status, 200);
  assert.deepEqual(await sent.json(), { ok: true });

  const got = await (await app.request(`/api/tours/${id}`)).json();
  assert.equal(got.status, 'received');
  assert.match(got.markdown, /^# Visite : /);
  assert.equal(got.tour.shots.length, 2);

  const shot = await app.request(`/api/tours/${id}/shots/s04`);
  assert.equal(shot.status, 200);
  assert.equal(shot.headers.get('content-type'), 'image/png');
  assert.equal(shot.headers.get('x-content-type-options'), 'nosniff');

  assert.equal((await upload(app, id, token, journal, files)).status, 401);
  assert.equal((await app.request(`/api/tours/${id}`, { headers: { 'x-user': 'u2' } })).status, 404);
  assert.equal((await app.request(`/api/tours/${id}/shots/s04`, { headers: { 'x-user': 'u2' } })).status, 404);
  assert.equal((await app.request(`/api/tours/${id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await app.request(`/api/tours/${id}`)).status, 404);
});

test('création : URL invalide refusée avec un message français', async () => {
  const res = await makeApp().request('/api/tours', json({ url: 'ftp://x' }));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /http\(s\)/);
});

test('envoi : sans jeton, mauvais jeton ou session inconnue → 401, jeton non consommé', async () => {
  const app = makeApp();
  const { id, token } = await create(app);
  const { journal, files } = fakeTour();
  for (const [sid, tok] of [[id, undefined], [id, 'x'.repeat(43)], ['inconnue', token]]) {
    const res = await upload(app, sid, tok, journal, files);
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, 'Session de visite invalide ou expirée.');
  }
  assert.equal((await upload(app, id, token, journal, files)).status, 200);
});

test('envoi : journal manquant, illisible ou invalide → 400, jeton non consommé', async () => {
  const app = makeApp();
  const { id, token } = await create(app);
  const { journal, files } = fakeTour();
  for (const bad of [undefined, 'pas du json', { ...journal, version: 2 }]) {
    assert.equal((await upload(app, id, token, bad, files)).status, 400);
  }
  assert.equal((await upload(app, id, token, journal, files)).status, 200);
});
```

- [ ] **Step 2 : lancer les tests, vérifier l'échec**

Run: `node --test apps/studio/server/tour-routes.test.mjs`
Expected: FAIL avec `Cannot find module './tour-routes.mjs'`.

- [ ] **Step 3 : écrire l'implémentation**

```js
// apps/studio/server/tour-routes.mjs
import { readFileSync } from 'node:fs';
import { bodyLimit } from 'hono/body-limit';
import { TOUR_LIMITS, TourError } from './tour.mjs';
import { TourSessionError } from './tours.mjs';

const JOURNAL_MAX = 2_000_000;
const IMAGE = { png: 'image/png', jpg: 'image/jpeg' };
const limit = (maxSize) => bodyLimit({ maxSize, onError: (c) => c.json({ error: 'Envoi trop volumineux.' }, 413) });
const notFound = (c) => c.json({ error: 'Introuvable.' }, 404);

const fail = (c, e) => {
  if (e instanceof TourError) return c.json({ error: e.message }, 400);
  if (e instanceof TourSessionError) return c.json({ error: e.message }, e.status);
  throw e;
};

export function mountTourRoutes(app, store) {
  // Compte connecté : la garde /api/* de mountAuth fournit c.get('user').
  app.post('/api/tours', limit(4_000), async (c) => {
    const { url } = await c.req.json().catch(() => ({}));
    try {
      return c.json(store.create(c.get('user').id, url), 201);
    } catch (e) {
      return fail(c, e);
    }
  });

  app.get('/api/tours/:id', (c) => {
    const view = store.get(c.req.param('id'), c.get('user').id);
    return view ? c.json(view) : notFound(c);
  });

  app.delete('/api/tours/:id', (c) => (store.discard(c.req.param('id'), c.get('user').id) ? c.json({ ok: true }) : notFound(c)));

  app.get('/api/tours/:id/shots/:shot', (c) => {
    const file = store.shotFile(c.req.param('id'), c.get('user').id, c.req.param('shot'));
    if (!file) return notFound(c);
    return c.body(readFileSync(file.path), 200, {
      'Content-Type': IMAGE[file.ext],
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'", // une capture ne doit jamais exécuter de script
    });
  });

  // Extension : ni cookie ni compte, seulement le jeton de la session. Hors /api, donc hors de la garde par cookie.
  app.put('/ext/tours/:id', limit(TOUR_LIMITS.totalBytes + 3_000_000), async (c) => {
    const id = c.req.param('id');
    const token = /^Bearer ([\w-]{43})$/.exec(c.req.header('authorization') ?? '')?.[1];
    // Le jeton est vérifié avant de lire un corps qui peut peser 100 Mo.
    if (!token || !store.canReceive(id, token)) return c.json({ error: 'Session de visite invalide ou expirée.' }, 401);

    const form = await c.req.parseBody({ all: true }).catch(() => undefined);
    const raw = form?.journal;
    if (typeof raw !== 'string' || raw.length > JOURNAL_MAX) return c.json({ error: 'Journal manquant ou trop volumineux (2 Mo maximum).' }, 400);
    let journal;
    try {
      journal = JSON.parse(raw);
    } catch {
      return c.json({ error: 'Journal illisible.' }, 400);
    }

    const files = Object.create(null);
    for (const shot of Array.isArray(journal?.shots) ? journal.shots : []) {
      const f = typeof shot?.file === 'string' ? form[shot.file] : undefined;
      if (f instanceof File) files[shot.file] = Buffer.from(await f.arrayBuffer());
    }
    try {
      store.receive(id, token, journal, files);
      return c.json({ ok: true });
    } catch (e) {
      return fail(c, e);
    }
  });
}
```

Dans `apps/studio/server/index.mjs` :
- ajouter après la ligne `import { createJob, … } from './runner.mjs';` :

```js
import { mountTourRoutes } from './tour-routes.mjs';
import { createTourStore } from './tours.mjs';
```

- ajouter juste après `app.get('/api/me', (c) => c.json({ login: c.get('user').login }));` :

```js
const tours = createTourStore({ root: jobDir('tours') });
mountTourRoutes(app, tours);
setInterval(() => tours.sweep(), 10 * 60_000).unref();
```

- [ ] **Step 4 : lancer les tests, vérifier qu'ils passent**

Run: `node --test apps/studio/server/tour-routes.test.mjs`
Expected: PASS (4 tests).

Run: `npm test -w apps/studio`
Expected: PASS (suite complète verte, sortie sans avertissement).

- [ ] **Step 5 : vérifier le câblage réel (garde par cookie)**

`index.mjs` démarre un serveur à l'import et ne peut pas être testé avec `node:test`. Écrire ce script **hors du dépôt** (`$env:TEMP\smoke-tours.mjs`, ne pas le committer) et l'exécuter depuis la racine du worktree avec `node $env:TEMP\smoke-tours.mjs` :

```js
import { spawn } from 'node:child_process';
const p = spawn(process.execPath, ['apps/studio/server/index.mjs'], { env: { ...process.env, PORT: '3999', SESSION_SECRET: 'x'.repeat(40) }, stdio: 'inherit' });
await new Promise((r) => setTimeout(r, 3000));
const put = await fetch('http://localhost:3999/ext/tours/x', { method: 'PUT' });
const post = await fetch('http://localhost:3999/api/tours', { method: 'POST' });
const get = await fetch('http://localhost:3999/api/tours/x');
console.log(put.status, await put.text());
console.log(post.status, await post.text());
console.log(get.status, await get.text());
p.kill();
```

Expected :
- `401 {"error":"Session de visite invalide ou expirée."}` (la route de l'extension répond sans cookie, avec son propre message) ;
- `401 {"error":"Connexion GitHub requise."}` pour `POST /api/tours` et pour `GET /api/tours/x` (la garde par cookie couvre les routes propriétaire).

- [ ] **Step 6 : commit**

```bash
git add apps/studio/server/tour-routes.mjs apps/studio/server/tour-routes.test.mjs apps/studio/server/index.mjs
git commit -m "feat(studio): routes de la visite guidée et câblage"
```

---

## Auto-revue

- **Couverture de la spec (sous-projet 2)** : création de session et jeton à usage unique, lié à un compte, temps constant, expiré à 60 minutes (Tasks 1 et 2) ; réception avec validation et masquage par `buildVisit` (Task 2) ; expiration et suppression à 24 heures avec dossier (Tasks 1, 2 et 3 : balayage toutes les 10 minutes) ; l'extension n'utilise aucun cookie (Task 3, route hors `/api`) ; pas de SSRF (l'URL n'est que validée) ; plafonds (corps limité à 103 Mo, journal à 2 Mo avant `JSON.parse`, captures et événements par `parseTour`) ; « Abandonner » (`DELETE`) ; lecture des captures pour la revue (`GET …/shots/:shot`).
- **Hors de ce plan, couvert par les sous-projets suivants** : ouverture de l'extension par un lien et liste fixe d'origines (4), étape et écran de revue, floutage, préremplissage (3), suppression de la session après la génération (3), génération de `visite.md` avec titre, contexte et interprétation IA à la revue (3, via `tourMarkdown`).
- **Cohérence des signatures** : `createTourStore` expose `create`, `get`, `discard`, `sweep` (Task 1) puis `canReceive`, `receive`, `shotFile` (Task 2) ; `mountTourRoutes` n'utilise que ces noms ; `httpUrl` est exporté en Task 1 avant son usage.
- **Risques connus** : sessions en mémoire (perdues au redémarrage, comme les jobs) ; `parseBody` charge l'envoi complet en mémoire (100 Mo au plus) ; CORS volontairement non activé : une extension avec `host_permissions` sur l'origine de Studio n'en a pas besoin, à confirmer au sous-projet 4.
