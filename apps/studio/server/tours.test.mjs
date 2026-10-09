import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fakeTour } from './tour-fixture.mjs';
import { TourError } from './tour.mjs';
import { TOUR_TTL, TourSessionError, createTourStore } from './tours.mjs';

const START = 1_000_000;
const setup = () => {
  const clock = { t: START };
  const root = mkdtempSync(join(tmpdir(), 'tours-'));
  return { clock, root, store: createTourStore({ root, now: () => clock.t }) };
};
const URL_OK = 'https://app.example.com';

test('createTourStore : supprime les captures orphelines au démarrage', () => {
  const root = mkdtempSync(join(tmpdir(), 'tours-'));
  const orphan = join(root, 'orpheline');
  mkdirSync(orphan);
  writeFileSync(join(orphan, 'capture.png'), 'capture');

  createTourStore({ root });

  assert.equal(existsSync(orphan), false);
});

test('create : session liée au compte, jeton opaque, URL réduite et http(s) obligatoire', () => {
  const { store } = setup();
  const t = store.create('u1', 'https://app.example.com/x?y=1');
  assert.match(t.token, /^[\w-]{43}$/);
  assert.equal(t.target, 'https://app.example.com/x');
  assert.equal(t.tokenExpiresAt, START + TOUR_TTL.tokenMs);
  assert.throws(() => store.create('u1', 'ftp://x'), TourError);
  assert.deepEqual(store.get(t.id, 'u1'), { id: t.id, status: 'waiting', target: 'https://app.example.com/x', expiresAt: START + TOUR_TTL.tokenMs });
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

test('create : les sessions en attente expirées ne bloquent plus le compte', () => {
  const { store, clock } = setup();
  const ids = [1, 2, 3].map(() => store.create('u1', URL_OK).id);
  clock.t += TOUR_TTL.tokenMs;

  const next = store.create('u1', URL_OK);

  assert.equal(store.get(ids[0], 'u1'), undefined);
  assert.equal(store.get(next.id, 'u1')?.id, next.id);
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

test('receive : une visite reçue reste disponible jusqu’à expiration de la session', () => {
  const { store, clock } = setup();
  const { id, token } = store.create('u1', URL_OK);
  const { journal, files } = fakeTour();
  store.receive(id, token, journal, files);

  clock.t += TOUR_TTL.tokenMs;
  assert.equal(store.get(id, 'u1')?.status, 'received');
  clock.t = START + TOUR_TTL.sessionMs - 1;
  assert.equal(store.get(id, 'u1')?.status, 'received');
  clock.t += 1;
  assert.equal(store.get(id, 'u1'), undefined);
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

test('get : une visite reçue expose ses étapes ; analysisInput seulement pour son propriétaire', () => {
  const { store } = setup();
  const { id, token } = store.create('u1', URL_OK);
  assert.equal(store.analysisInput(id, 'u1'), undefined);
  assert.equal(store.get(id, 'u1').steps, undefined);

  const { journal, files } = fakeTour();
  store.receive(id, token, journal, files);
  const view = store.get(id, 'u1');
  assert.deepEqual(view.steps.map((s) => s.events), [[0, 1, 2, 3], [4, 5, 6, 7, 8]]);
  assert.equal(store.analysisInput(id, 'u2'), undefined);
  const input = store.analysisInput(id, 'u1');
  assert.equal(input.markdown, view.markdown);
  assert.deepEqual(input.shots.map((s) => [s.id, s.ext, existsSync(s.path)]), [['s04', 'png', true], ['s09', 'png', true]]);
});