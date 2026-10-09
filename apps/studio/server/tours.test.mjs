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