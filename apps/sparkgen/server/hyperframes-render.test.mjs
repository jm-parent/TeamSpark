import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compositionFor } from './hyperframes-render.mjs';

test('compositionFor déclare une timeline en pause enregistrée pour HyperFrames', () => {
  const html = compositionFor({ id: 'scene-1', html: '<p>Bonjour</p>', duree: 3 });
  assert.match(html, /data-composition-id="scene-1"/);
  assert.match(html, /data-duration="3"/);
  assert.match(html, /gsap\.timeline\(\{ paused: true \}\)/);
  assert.match(html, /window\.__timelines\["scene-1"\] = tl/);
  assert.match(html, /<div class="clip"[^>]*>\s*<p>Bonjour<\/p>/);
});
