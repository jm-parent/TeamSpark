import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateStoryboard, applyEdit } from './storyboard.mjs';

const scene = (id, duree = 10) => ({
  id,
  titre: `Titre ${id}`,
  duree,
  message: `Message ${id}`,
  texte_ecran: `Écran ${id}`,
  visuel: { type: 'texte' },
});

const storyboard = (scenes, status = 'draft') => ({
  version: 1,
  status,
  options: { ton: 'sobre', langue: 'fr', logo: 'ai', imageUsage: 50 },
  scenes,
});

test('un storyboard valide est accepté', () => {
  const sb = storyboard([scene('s1', 5), scene('s2', 60)]);
  assert.deepEqual(validateStoryboard(sb), { ok: true, value: sb });
});

test('une durée de 4 secondes est rejetée', () => {
  const r = validateStoryboard(storyboard([scene('s1', 4)]));
  assert.equal(r.ok, false);
  assert.match(r.errors.join('\n'), /durée/);
});

test('une durée de 61 secondes est rejetée', () => {
  const r = validateStoryboard(storyboard([scene('s1', 61)]));
  assert.equal(r.ok, false);
  assert.match(r.errors.join('\n'), /durée/);
});

test('un total de 361 secondes est rejeté, 360 accepté', () => {
  const durations = [60, 60, 60, 60, 60, 56, 5];
  assert.equal(durations.reduce((a, b) => a + b), 361);
  const over = validateStoryboard(storyboard(durations.map((d, i) => scene(`s${i}`, d))));
  assert.equal(over.ok, false);
  assert.match(over.errors.join('\n'), /361|maximum 360/);

  const exact = validateStoryboard(storyboard(Array.from({ length: 6 }, (_, i) => scene(`s${i}`, 60))));
  assert.equal(exact.ok, true);
});

test('un id dupliqué est rejeté', () => {
  const r = validateStoryboard(storyboard([scene('s1'), scene('s1')]));
  assert.equal(r.ok, false);
  assert.match(r.errors.join('\n'), /déjà utilisé/);
});

test('move change l’ordre sans toucher aux durées', () => {
  const sb = storyboard([scene('a', 5), scene('b', 20), scene('c', 30)]);
  const next = applyEdit(sb, { type: 'move', id: 'a', to: 2 });
  assert.deepEqual(next.scenes.map((s) => s.id), ['b', 'c', 'a']);
  assert.deepEqual(next.scenes.map((s) => s.duree), [20, 30, 5]);
});

test('applyEdit refuse un storyboard validated', () => {
  const sb = storyboard([scene('s1')], 'validated');
  assert.throws(() => applyEdit(sb, { type: 'update', id: 's1', patch: { duree: 20 } }), /validé/);
});

test('update ne modifie que la scène ciblée et ne touche pas à l’entrée', () => {
  const sb = storyboard([scene('s1'), scene('s2'), scene('s3')]);
  const snapshot = structuredClone(sb);
  const next = applyEdit(sb, { type: 'update', id: 's2', patch: { titre: 'Nouveau', duree: 25 } });
  assert.deepEqual(sb, snapshot);
  assert.deepEqual(next.scenes[0], snapshot.scenes[0]);
  assert.deepEqual(next.scenes[2], snapshot.scenes[2]);
  assert.equal(next.scenes[1].titre, 'Nouveau');
  assert.equal(next.scenes[1].duree, 25);
  assert.equal(next.scenes[1].message, snapshot.scenes[1].message);
});

test('applyEdit refuse une modification qui rend le storyboard invalide', () => {
  const sb = storyboard([scene('s1')]);
  assert.throws(() => applyEdit(sb, { type: 'update', id: 's1', patch: { duree: 3 } }), /Modification refusée/);
});
