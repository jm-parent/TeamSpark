import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_VIDEO_ENGINE, VIDEO_ENGINES, availableVideoEngines, videoEngineFor } from './engines.mjs';

test('moteur vidéo : valeur connue gardée, inconnue ramenée à brag', () => {
  assert.deepEqual(VIDEO_ENGINES, ['brag', 'hyperframes', 'raea']);
  assert.equal(DEFAULT_VIDEO_ENGINE, 'brag');
  assert.equal(videoEngineFor('raea'), 'raea');
  assert.equal(videoEngineFor('hyperframes'), 'hyperframes');
  assert.equal(videoEngineFor('nope'), 'brag');
  assert.equal(videoEngineFor(undefined), 'brag');
});

test('moteurs proposés : brag et hyperframes toujours, raea seulement si présent', () => {
  const engines = availableVideoEngines();
  assert.equal(engines.brag, true);
  assert.equal(engines.hyperframes, true);
  assert.equal(typeof engines.raea, 'boolean');
});
