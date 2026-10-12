import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_PREFS, SLEEP_AFTER, activityText, getSparkySnap, pickGear, pickMood, sanitizePrefs, sparkyActivity } from './sparkyStore.ts';

test("l'humeur suit la priorité déplacement > nourrissage > joie > réflexion > parole > sursaut > saisie > sommeil", () => {
  assert.equal(pickMood({}), 'idle');
  assert.equal(pickMood({ sleeping: true }), 'sleeping');
  assert.equal(pickMood({ sleeping: true, typing: true }), 'typing');
  assert.equal(pickMood({ typing: true, startled: true }), 'startled');
  assert.equal(pickMood({ startled: true, thinking: true }), 'thinking');
  assert.equal(pickMood({ typing: true }), 'typing');
  assert.equal(pickMood({ typing: true, thinking: true }), 'thinking');
  assert.equal(pickMood({ thinking: true, talking: true }), 'thinking');
  assert.equal(pickMood({ talking: true, startled: true }), 'talking');
  assert.equal(pickMood({ thinking: true, cheer: true }), 'cheer');
  assert.equal(pickMood({ cheer: true, eating: true }), 'eating');
  assert.equal(pickMood({ eating: true, trip: true, talking: true }), 'trip');
});

test('Sparky dort après 30 s sans activité et se réveille en sursaut', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  sparkyActivity();
  t.mock.timers.tick(SLEEP_AFTER - 1);
  assert.equal(getSparkySnap().sleeping, false);
  sparkyActivity(); // une activité repousse le sommeil
  t.mock.timers.tick(SLEEP_AFTER - 1);
  assert.equal(getSparkySnap().sleeping, false);
  t.mock.timers.tick(1);
  assert.equal(getSparkySnap().sleeping, true);
  sparkyActivity();
  assert.equal(getSparkySnap().sleeping, false);
  assert.equal(getSparkySnap().startled, true);
  t.mock.timers.tick(900);
  assert.equal(getSparkySnap().startled, false);
});

test("l'activité expliquée dit quoi et pourquoi", () => {
  assert.equal(activityText({ quoi: 'J’analyse votre dépôt', pourquoi: 'pour préparer la vidéo' }), 'J’analyse votre dépôt pour préparer la vidéo.');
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
