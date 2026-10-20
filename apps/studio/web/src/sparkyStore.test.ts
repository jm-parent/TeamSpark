import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUBBLE_MS, DEFAULT_PREFS, SLEEP_AFTER, activityText, errorMood, getSparkySnap, pickGear, pickMood, sanitizePrefs, sparkyActivity, sparkyDismiss, sparkyReact, sparkySay, sparkySetBusy, successMood } from './sparkyStore.ts';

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
  assert.equal(pickMood({ thinking: true, emotion: 'joy' }), 'joy');
  assert.equal(pickMood({ emotion: 'joy', eating: true }), 'eating');
  assert.equal(pickMood({ thinking: true, hungry: true }), 'hungry');
  assert.equal(pickMood({ thinking: true, effort: 'tired' }), 'tired');
  assert.equal(pickMood({ effort: 'tired' }), 'idle'); // la fatigue ne se voit que pendant un travail
  assert.equal(pickMood({ talking: true, emotion: 'sad' }), 'sad'); // l'erreur garde son visage pendant que la bulle parle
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

test('activity message announces work, replaces meaningful phases, then reports completion', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const id = Symbol();
  sparkySetBusy(id, { quoi: 'Je parcours le dossier', pourquoi: 'pour repérer le code utile' });
  assert.equal(getSparkySnap().bubble?.text, 'Je parcours le dossier pour repérer le code utile.');

  sparkySetBusy(id, { quoi: 'J’analyse le code', pourquoi: 'pour préparer la vidéo' });
  assert.equal(getSparkySnap().bubble?.text, 'J’analyse le code pour préparer la vidéo.');

  sparkySetBusy(id);
  assert.equal(getSparkySnap().busy, undefined);
  assert.equal(getSparkySnap().bubble?.text, 'C’est terminé !');
  sparkyDismiss();
});

test('activity update becomes the latest active work', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const first = Symbol();
  const second = Symbol();
  sparkySetBusy(first, { quoi: 'J’importe le dépôt', pourquoi: 'pour préparer le projet' });
  sparkySetBusy(second, { quoi: 'Je charge un exemple', pourquoi: 'pour compléter le formulaire' });

  sparkySetBusy(first, { quoi: 'J’analyse le dépôt', pourquoi: 'pour préparer la vidéo' });
  assert.equal(getSparkySnap().busy?.quoi, 'J’analyse le dépôt');
  assert.equal(getSparkySnap().bubble?.text, 'J’analyse le dépôt pour préparer la vidéo.');

  sparkySetBusy(first);
  assert.equal(getSparkySnap().busy?.quoi, 'Je charge un exemple');
  assert.equal(getSparkySnap().bubble?.text, 'Je charge un exemple pour compléter le formulaire.');
  sparkySetBusy(second);
  sparkyDismiss();
});

test('activity message does not replace an error bubble', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const id = Symbol();
  sparkySetBusy(id, { quoi: 'J’analyse le dossier', pourquoi: 'pour préparer la vidéo' });
  sparkySay('Le dossier ne peut pas être analysé.', 'error');

  sparkySetBusy(id, { quoi: 'Je relis le dossier', pourquoi: 'pour préparer la vidéo' });
  assert.equal(getSparkySnap().bubble?.text, 'Le dossier ne peut pas être analysé.');
  sparkySetBusy(id);
  assert.equal(getSparkySnap().bubble?.text, 'Le dossier ne peut pas être analysé.');
  sparkyDismiss();
});

test('clearing work after leaving a flow does not announce completion', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const id = Symbol();
  sparkySetBusy(id, { quoi: 'J’analyse le dossier', pourquoi: 'pour préparer la vidéo' });

  sparkySetBusy(id, undefined, false);
  assert.equal(getSparkySnap().busy, undefined);
  assert.equal(getSparkySnap().bubble, undefined);
  sparkyDismiss();
});

test("l'accessoire dépend de la hauteur et de la distance", () => {
  assert.equal(pickGear(500, 40), 'walk');
  assert.equal(pickGear(100, 150), 'ladder');
  assert.equal(pickGear(100, 300), 'wings');
  assert.equal(pickGear(100, 500), 'jetpack');
  assert.equal(pickGear(900, 150), 'jetpack');
});

test("l'humeur suit la série d'erreurs puis de succès", (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.deepEqual([1, 2, 3, 9].map(errorMood), ['sad', 'frustrated', 'angry', 'angry']);
  assert.deepEqual([1, 2, 3].map(successMood), ['joy', 'joy', 'proud']);

  sparkyReact('success');
  t.mock.timers.tick(5000); // repart d'une série vide
  for (const mood of ['sad', 'frustrated', 'angry', 'angry']) {
    sparkyReact('error');
    assert.equal(getSparkySnap().emotion, mood);
  }
  sparkyReact('stepOk');
  assert.equal(getSparkySnap().emotion, 'angry'); // une étape validée ne masque pas l'erreur

  sparkyReact('success'); // soulagé, puis très heureux
  assert.equal(getSparkySnap().emotion, 'content');
  t.mock.timers.tick(1500);
  assert.equal(getSparkySnap().emotion, 'joy');
  t.mock.timers.tick(2400);
  assert.equal(getSparkySnap().emotion, undefined);

  sparkyReact('success');
  sparkyReact('success');
  assert.equal(getSparkySnap().emotion, 'proud'); // 3 succès d'affilée
  t.mock.timers.tick(3000);
  assert.equal(getSparkySnap().emotion, undefined);
});

test("l'émotion d'une erreur dure autant que sa bulle", (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  sparkySay('Échec', 'error');
  assert.equal(getSparkySnap().emotion, 'sad');
  sparkyDismiss();
  assert.equal(getSparkySnap().emotion, undefined);
  sparkyReact('success'); // remet la série d'erreurs à zéro
  t.mock.timers.tick(5000);
});

test('la faim est un état bref', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  sparkyReact('hungry');
  assert.equal(getSparkySnap().hungry, true);
  t.mock.timers.tick(1600);
  assert.equal(getSparkySnap().hungry, false);
});

test("un long travail fatigue Sparky, la fin du travail le repose", (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const id = Symbol();
  sparkySetBusy(id, { quoi: 'Je génère la vidéo', pourquoi: 'pour vous la livrer' });
  t.mock.timers.tick(45_000);
  assert.equal(getSparkySnap().effort, 'grinding');
  t.mock.timers.tick(135_000);
  assert.equal(getSparkySnap().effort, 'tired');
  sparkySetBusy(id, undefined, false);
  assert.equal(getSparkySnap().effort, undefined);
  sparkyDismiss();
});

test('les préférences invalides retombent sur les défauts', () => {
  assert.deepEqual(sanitizePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(sanitizePrefs({ color: 'rose', hat: 'crown', glasses: 'sun', visible: false, bubbleScale: 1.3 }), { color: 'rose', hat: 'crown', glasses: 'sun', visible: false, bubbleScale: 1.3 });
  assert.deepEqual(sanitizePrefs({ color: 'noir', hat: 3, glasses: {}, visible: 'oui', bubbleScale: 'grand' }), DEFAULT_PREFS);
});

test('la taille des bulles reste entre 80 % et 160 %, par pas de 10 %', () => {
  assert.equal(sanitizePrefs({ bubbleScale: 0.2 }).bubbleScale, 0.8);
  assert.equal(sanitizePrefs({ bubbleScale: 9 }).bubbleScale, 1.6);
  assert.equal(sanitizePrefs({ bubbleScale: 1.23 }).bubbleScale, 1.2);
});

test('chaque message disparaît tout seul, erreurs comprises', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const kind of ['hint', 'error'] as const) {
    sparkySay('Un message', kind);
    t.mock.timers.tick(BUBBLE_MS[kind] - 1);
    assert.equal(getSparkySnap().bubble?.text, 'Un message');
    t.mock.timers.tick(1);
    assert.equal(getSparkySnap().bubble, undefined);
  }
});

