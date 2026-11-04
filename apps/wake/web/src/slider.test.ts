import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampPosition, positionFromPointer, stepPosition } from './slider.ts';

test('clampPosition borne entre 0 et 100', () => {
  assert.equal(clampPosition(-5), 0);
  assert.equal(clampPosition(120), 100);
  assert.equal(clampPosition(42), 42);
});

test('positionFromPointer convertit un x écran en pourcentage', () => {
  const rect = { left: 100, width: 200 };
  assert.equal(positionFromPointer(200, rect), 50);
  assert.equal(positionFromPointer(50, rect), 0);
  assert.equal(positionFromPointer(400, rect), 100);
});

test('positionFromPointer tolère une largeur nulle', () => {
  assert.equal(positionFromPointer(10, { left: 0, width: 0 }), 50);
});

test('stepPosition déplace par pas de 2, ou 10 avec Shift', () => {
  assert.equal(stepPosition(50, 'ArrowLeft', false), 48);
  assert.equal(stepPosition(50, 'ArrowRight', true), 60);
  assert.equal(stepPosition(3, 'ArrowLeft', false), 1);
  assert.equal(stepPosition(99, 'ArrowRight', true), 100);
});

test('stepPosition gère Home, End et ignore les autres touches', () => {
  assert.equal(stepPosition(40, 'Home', false), 0);
  assert.equal(stepPosition(40, 'End', false), 100);
  assert.equal(stepPosition(40, 'a', false), null);
});
