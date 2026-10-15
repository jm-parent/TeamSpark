import assert from 'node:assert/strict';
import { test } from 'node:test';
import { poke, sanitizeSeeds, seedTarget, seedTotal, stepSeed, suckSeed, type Body } from './seedsStore.ts';

const body = (p: Partial<Body> = {}): Body => ({ id: 1, x: 100, y: 0, vx: 0, vy: 0, rot: 0, rest: false, ...p });

test('une graine par pourcent de quota restant', () => {
  assert.equal(seedTotal(16), 84);
  assert.equal(seedTotal(0), 100);
  assert.equal(seedTotal(100), 0);
  assert.equal(seedTotal(250), 0);
});

test('les graines restantes suivent le quota restant, sans regain', () => {
  assert.equal(seedTarget(84, 84, 16), 84);
  assert.equal(seedTarget(84, 84, 58), 42); // la moitié du quota restant a été consommée
  assert.equal(seedTarget(84, 84, 100), 0);
  assert.equal(seedTarget(84, 84, 5), 84); // remise à zéro du quota : pas de nouvelles graines
  assert.equal(seedTarget(0, 0, 10), 0);
});

test('une graine lâchée en l’air retombe, rebondit puis s’immobilise au sol', () => {
  const b = body({ y: 300, vx: 80 });
  let bounced = false;
  for (let i = 0; i < 600 && !b.rest; i++) {
    stepSeed(b, 1 / 60, 1000);
    bounced ||= b.y === 0 && b.vy > 0;
  }
  assert.ok(bounced);
  assert.ok(b.rest && b.y === 0 && b.vy === 0 && b.vx === 0);
});

test('les murs renvoient la graine', () => {
  const b = body({ x: 995, y: 0, vx: 400, vy: 0 });
  stepSeed(b, 1 / 60, 1000);
  assert.ok(b.x <= 1000 && b.vx < 0);
});

test('une graine au repos ne bouge pas', () => {
  const b = body({ rest: true });
  stepSeed(b, 1 / 60, 1000);
  assert.deepEqual(b, body({ rest: true }));
});

test('l’aspirateur emporte une graine au repos hors de l’écran, du côté aspiré', () => {
  for (const dir of [-1, 1] as const) {
    const b = body({ x: 500, rest: true });
    let gone = false;
    for (let i = 0; i < 600 && !gone; i++) gone = suckSeed(b, 1 / 60, dir, 1000);
    assert.ok(gone && !b.rest);
    assert.ok(dir > 0 ? b.x > 1000 : b.x < 0);
  }
});

test('un clic fait sauter la graine touchée et bouscule ses voisines proches seulement', () => {
  const a = body({ id: 1, x: 100, rest: true });
  const near = body({ id: 2, x: 110, rest: true });
  const far = body({ id: 3, x: 400, rest: true });
  poke([a, near, far], 1, 95, () => 0.5);
  assert.ok(a.vy > 0 && !a.rest && a.vx > 0); // pointeur à gauche → part vers la droite
  assert.ok(near.vy > 0 && near.vy < a.vy);
  assert.ok(far.rest && far.vy === 0);
});

test('des données corrompues donnent un sol vide', () => {
  const empty = { total: 0, remAtDrop: 0, seeds: [] };
  assert.deepEqual(sanitizeSeeds(null), empty);
  assert.deepEqual(sanitizeSeeds({ total: 'x', remAtDrop: 10, seeds: [{ id: 1, fx: 0.5 }] }), empty);
  assert.deepEqual(sanitizeSeeds({ total: 2, remAtDrop: 2, seeds: [{ id: 1, fx: 4 }, { id: 'a' }, null] }), {
    total: 2,
    remAtDrop: 2,
    seeds: [{ id: 1, fx: 1 }],
  });
});
