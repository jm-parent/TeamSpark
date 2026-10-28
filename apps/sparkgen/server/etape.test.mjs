import { test } from 'node:test';
import assert from 'node:assert/strict';
import { etapeMax, resolveEtape } from './etape.mjs';

test('l’étape maximale suit l’état réel du job', () => {
  assert.equal(etapeMax({ status: 'running', storyboard: undefined, frozen: false }), 'generation');
  assert.equal(etapeMax({ status: 'done', storyboard: undefined, frozen: false }), 'script');
  assert.equal(etapeMax({ status: 'done', storyboard: { themeValidated: false }, frozen: false }), 'design');
  assert.equal(etapeMax({ status: 'done', storyboard: { themeValidated: true }, frozen: false }), 'timeline');
  assert.equal(etapeMax({ status: 'done', storyboard: { themeValidated: true }, frozen: true }), 'video');
});

test('l’étape enregistrée ne dépasse jamais le maximum, et les étapes non pilotables sont ignorées', () => {
  assert.equal(resolveEtape({ max: 'design', stored: 'timeline' }), 'design');
  assert.equal(resolveEtape({ max: 'timeline', stored: 'design' }), 'design');
  assert.equal(resolveEtape({ max: 'timeline', stored: 'generation' }), 'timeline');
  assert.equal(resolveEtape({ max: 'timeline', stored: undefined }), 'timeline');
});
