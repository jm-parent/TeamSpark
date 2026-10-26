import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moodFor, type MascotSignal } from './mascot/mood.ts';

test('chaque signal a un état de la mascotte', () => {
  const signals: MascotSignal[] = ['idle', 'ai', 'working', 'done', 'error', 'cancelled'];
  for (const s of signals) assert.ok(moodFor(s).state, s);
});

test("le repos est silencieux, l'erreur et la fin ont une bulle", () => {
  assert.equal(moodFor('idle').message, null);
  assert.equal(moodFor('error').state, 'alerting');
  assert.notEqual(moodFor('error').message, null);
  assert.equal(moodFor('done').state, 'celebrate');
});
