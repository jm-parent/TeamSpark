import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_PREFS, pickGear, pickMood, sanitizePrefs } from './sparkyStore.ts';

test("l'humeur suit la priorité déplacement > nourrissage > joie > parole > réflexion > saisie", () => {
  assert.equal(pickMood({}), 'idle');
  assert.equal(pickMood({ typing: true }), 'typing');
  assert.equal(pickMood({ typing: true, thinking: true }), 'thinking');
  assert.equal(pickMood({ thinking: true, talking: true }), 'talking');
  assert.equal(pickMood({ talking: true, cheer: true }), 'cheer');
  assert.equal(pickMood({ cheer: true, eating: true }), 'eating');
  assert.equal(pickMood({ eating: true, trip: true, talking: true }), 'trip');
});

test("l'accessoire dépend de la hauteur et de la distance", () => {
  assert.equal(pickGear(500, 40), 'walk');
  assert.equal(pickGear(100, 150), 'ladder');
  assert.equal(pickGear(100, 300), 'wings');
  assert.equal(pickGear(100, 500), 'jetpack');
  assert.equal(pickGear(900, 150), 'jetpack');
});

test('les préférences invalides retombent sur les défauts', () => {
  assert.deepEqual(sanitizePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(sanitizePrefs({ color: 'rose', hat: 'crown', glasses: 'sun', visible: false }), { color: 'rose', hat: 'crown', glasses: 'sun', visible: false });
  assert.deepEqual(sanitizePrefs({ color: 'noir', hat: 3, glasses: {}, visible: 'oui' }), DEFAULT_PREFS);
});
