import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmSceneSwitch, moveSceneId, neighbourSceneId } from './sceneNavigation.ts';

const ids = ['a', 'b', 'c'];

test('changer de scène sans modification ne demande pas de confirmation', () => {
  assert.equal(confirmSceneSwitch(false, () => false), true);
});

test('changer de scène avec modifications demande confirmation', () => {
  let asked = 0;
  assert.equal(confirmSceneSwitch(true, () => { asked++; return false; }), false);
  assert.equal(asked, 1);
});

test('la scène voisine suit l’ordre du storyboard', () => {
  assert.equal(neighbourSceneId(ids, 'b', 1), 'c');
  assert.equal(neighbourSceneId(ids, 'b', -1), 'a');
});

test('au bord, la sélection ne boucle pas', () => {
  assert.equal(neighbourSceneId(ids, 'a', -1), 'a');
  assert.equal(neighbourSceneId(ids, 'c', 1), 'c');
});

test('un id inconnu ne change pas la sélection', () => {
  assert.equal(neighbourSceneId(ids, 'z', 1), 'z');
});

test('déplacer une scène vers l’avant ou vers l’arrière, à une position d’insertion', () => {
  assert.deepEqual(moveSceneId(ids, 'a', 2), ['b', 'a', 'c']);
  assert.deepEqual(moveSceneId(ids, 'a', 3), ['b', 'c', 'a']);
  assert.deepEqual(moveSceneId(ids, 'c', 0), ['c', 'a', 'b']);
  assert.deepEqual(moveSceneId(ids, 'c', 1), ['a', 'c', 'b']);
});

test('déposer une scène à sa place ou juste après elle ne change rien', () => {
  assert.equal(moveSceneId(ids, 'b', 1), ids);
  assert.equal(moveSceneId(ids, 'b', 2), ids);
});

test('une position ou un id invalide ne change rien', () => {
  assert.equal(moveSceneId(ids, 'z', 0), ids);
  assert.equal(moveSceneId(ids, 'a', -1), ids);
  assert.equal(moveSceneId(ids, 'a', 4), ids);
});
