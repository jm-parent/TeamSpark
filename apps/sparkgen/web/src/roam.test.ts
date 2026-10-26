import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initialRoam, stepRoam } from './mascot/roam.ts';

const never = () => 0.99;

test('la mascotte avance dans sa direction', () => {
  const r = stepRoam(initialRoam(), 1000, 500, never);
  assert.equal(r.x, 40);
  assert.equal(r.dir, 1);
});

test('au bord, elle fait demi-tour et marque une pause', () => {
  const r = stepRoam({ x: 495, dir: 1, pause: 0 }, 1000, 500, never);
  assert.equal(r.x, 500);
  assert.equal(r.dir, -1);
  assert.ok(r.pause > 0);
});

test('pendant la pause, elle ne bouge pas et le compte diminue', () => {
  const r = stepRoam({ x: 100, dir: -1, pause: 1000 }, 300, 500, never);
  assert.equal(r.x, 100);
  assert.equal(r.pause, 700);
});

test('au bout de la pause, elle repart', () => {
  const r = stepRoam({ x: 100, dir: -1, pause: 200 }, 300, 500, never);
  assert.equal(r.pause, 0);
  const next = stepRoam(r, 1000, 500, never);
  assert.equal(next.x, 60);
});

test('une petite fenêtre (maxX 0) reste bornée à 0', () => {
  const r = stepRoam(initialRoam(), 1000, 0, never);
  assert.equal(r.x, 0);
});
