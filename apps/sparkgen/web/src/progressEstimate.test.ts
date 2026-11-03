import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creepPercent } from './progressEstimate.ts';

test('sans mesure moyenne, l’avancement reste à l’étape réelle', () => {
  assert.equal(creepPercent(33, 50, 60_000, null), 33);
  assert.equal(creepPercent(33, 50, 60_000, 0), 33);
});

test('au temps moyen, l’avancement a parcouru environ 63 % de l’étape', () => {
  const value = creepPercent(0, 100, 20_000, 20_000);
  assert.ok(Math.abs(value - 63.2) < 0.1, `valeur ${value}`);
});

test('l’avancement croît sans reculer', () => {
  let previous = -1;
  for (let t = 0; t <= 300_000; t += 500) {
    const value = creepPercent(16, 33, t, 40_000);
    assert.ok(value >= previous);
    previous = value;
  }
});

test('l’avancement n’atteint jamais l’étape suivante, même très tard', () => {
  assert.ok(creepPercent(16, 33, 10_000_000, 1_000) < 33);
  assert.ok(creepPercent(16, 33, 10_000_000, 1_000) >= 16 + 17 * 0.95);
});
