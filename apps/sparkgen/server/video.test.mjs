import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendUsage, documentFor, frameCount, isFrozen, readUsageEvents, readVideo, writeVideo } from './video.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'sparkgen-video-'));

test('une scène de N secondes fait N × 25 images', () => {
  assert.equal(frameCount(6), 150);
  assert.equal(frameCount(2.5), 63);
});

test('le document garde le fragment de la maquette dans un viewport 1280×720', () => {
  const doc = documentFor('<div class="x">ok</div>');
  assert.match(doc, /width:1280px/);
  assert.match(doc, /height:720px/);
  assert.match(doc, /<body><div class="x">ok<\/div><\/body>/);
});

test('l’état vidéo marque le storyboard figé, et se relit tel quel', () => {
  const dir = tmp();
  try {
    assert.equal(isFrozen(dir), false);
    assert.equal(readVideo(dir), null);
    writeVideo(dir, { status: 'rendering', frame: 3, frames: 10 });
    assert.equal(isFrozen(dir), true);
    assert.deepEqual(readVideo(dir), { status: 'rendering', frame: 3, frames: 10 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('les événements d’usage sont ajoutés en JSON lines et relus dans l’ordre', () => {
  const dir = tmp();
  try {
    assert.deepEqual(readUsageEvents(dir), []);
    appendUsage(dir, { step: 'plan', inputTokens: 10 });
    appendUsage(dir, { step: 'scene-1', inputTokens: 20 });
    assert.deepEqual(readUsageEvents(dir), [
      { step: 'plan', inputTokens: 10 },
      { step: 'scene-1', inputTokens: 20 },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
