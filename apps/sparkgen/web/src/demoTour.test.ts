import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mascotSpot } from './demoTour.ts';

test('la mascotte se place à droite de la cible quand la place existe', () => {
  assert.deepEqual(mascotSpot({ top: 100, left: 100, right: 500, bottom: 300 }, 1280, 800), { top: 100, left: 516 });
});

test('la mascotte passe à gauche puis dessous quand la droite est pleine', () => {
  assert.deepEqual(mascotSpot({ top: 100, left: 900, right: 1200, bottom: 300 }, 1280, 800), { top: 100, left: 644 });
  assert.deepEqual(mascotSpot({ top: 100, left: 20, right: 780, bottom: 300 }, 800, 800), { top: 316, left: 20 });
});

test('sur écran étroit, la mascotte n’est pas placée à côté de la cible', () => {
  assert.equal(mascotSpot({ top: 100, left: 0, right: 300, bottom: 300 }, 390, 800), null);
});
