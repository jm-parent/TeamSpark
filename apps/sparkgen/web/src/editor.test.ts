import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyEdit, STORYBOARD_LIMITS, validateStoryboard } from '../../server/storyboard.mjs';
import {
  LIMITS,
  createScene,
  moveScene,
  sceneErrors,
  storyboardErrors,
  totalDuration,
  type Options,
  type Scene,
} from './editor.ts';

const options: Options = { ton: 'sobre', langue: 'fr', logo: 'ai', imageUsage: 50 };

const scene = (id: string, duree = 10, patch: Partial<Scene> = {}): Scene => ({
  id,
  titre: `Titre ${id}`,
  duree,
  message: `Message ${id}`,
  texte_ecran: '',
  visuel: { type: 'aucun' },
  ...patch,
});

const serverOk = (scenes: Scene[]) =>
  validateStoryboard({ version: 1, status: 'draft', options, scenes }).ok;

test('les bornes locales reprennent celles du serveur', () => {
  assert.deepEqual(LIMITS, STORYBOARD_LIMITS);
});

test('durée de scène : bornes 5 à 60 incluses, hors bornes refusées', () => {
  assert.deepEqual(sceneErrors(scene('a', 5), 0), []);
  assert.deepEqual(sceneErrors(scene('a', 60), 0), []);
  assert.equal(sceneErrors(scene('a', 4), 0).length, 1);
  assert.equal(sceneErrors(scene('a', 61), 0).length, 1);
  assert.equal(sceneErrors(scene('a', 5.5), 0).length, 1);
});

test('titre et message obligatoires, texte écran chaîne', () => {
  assert.match(sceneErrors(scene('a', 10, { titre: '  ' }), 0)[0], /titre obligatoire/);
  assert.match(sceneErrors(scene('a', 10, { message: '' }), 0)[0], /message obligatoire/);
  assert.equal(sceneErrors(scene('a', 10, { texte_ecran: 3 as unknown as string }), 0).length, 1);
});

test('total : 360 s accepté, 361 s refusé', () => {
  const six = Array.from({ length: 36 }, (_, i) => scene(`s${i}`, 10));
  assert.equal(totalDuration(six), 360);
  assert.deepEqual(storyboardErrors(six), []);
  const over = [...six.slice(0, 35), scene('extra', 11)];
  assert.equal(totalDuration(over), 361);
  assert.match(storyboardErrors(over).join(' '), /361 s : maximum 360 s/);
});

test('identifiants dupliqués signalés', () => {
  assert.match(storyboardErrors([scene('a'), scene('a')]).join(' '), /déjà utilisé/);
});

test('createScene donne un id unique et ajoute une scène à la bonne durée minimale', () => {
  const first = createScene([]);
  const second = createScene([first]);
  assert.notEqual(first.id, second.id);
  assert.equal(first.duree, LIMITS.sceneMin);
});

test('moveScene suit la sémantique de applyEdit(move) du serveur', () => {
  const scenes = [scene('a'), scene('b'), scene('c'), scene('d')];
  for (const [from, to] of [[0, 2], [3, 0], [1, 1]]) {
    const local = moveScene(scenes, from, to).map((s) => s.id);
    const server = applyEdit(
      { version: 1, status: 'draft', options, scenes },
      { type: 'move', id: scenes[from].id, to },
    ).scenes.map((s: Scene) => s.id);
    assert.deepEqual(local, server);
  }
});

test('parité avec validateStoryboard du serveur sur les cas limites', () => {
  const cases: Scene[][] = [
    [scene('a', 5)],
    [scene('a', 4)],
    [scene('a', 61)],
    [scene('a', 10, { titre: '' })],
    [scene('a', 10, { message: ' ' })],
    [scene('a', 10, { visuel: { type: 'inconnu' as 'aucun' } })],
    [scene('a', 10), scene('a', 10)],
    Array.from({ length: 36 }, (_, i) => scene(`s${i}`, 10)),
    [...Array.from({ length: 36 }, (_, i) => scene(`s${i}`, 10)), scene('x', 6)],
    [],
  ];
  for (const scenes of cases) {
    assert.equal(storyboardErrors(scenes).length === 0, serverOk(scenes), JSON.stringify(scenes.map((s) => s.duree)));
  }
});
