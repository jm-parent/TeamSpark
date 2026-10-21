import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neighbourSceneId } from './sceneNavigation.ts';

const ids = ['a', 'b', 'c'];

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
