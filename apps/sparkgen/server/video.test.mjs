import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendUsage, documentFor, frameCount, interactiveStateName, isFrozen, readInteractive, readUsageEvents, readVideo, writeInteractive, writeVideo } from './video.mjs';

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

test('les états interactifs ont un fichier par moteur, lus et écrits séparément', () => {
  const dir = tmp();
  try {
    assert.equal(interactiveStateName(), 'interactive.json');
    assert.equal(interactiveStateName('hyperframes'), 'interactive.json');
    assert.equal(interactiveStateName('brag'), 'interactive-brag.json');
    assert.equal(interactiveStateName('raea'), 'interactive-raea.json');
    writeInteractive(dir, { status: 'done' }, 'brag');
    assert.deepEqual(readInteractive(dir, 'brag'), { status: 'done' });
    assert.equal(readInteractive(dir, 'raea'), null);
    assert.equal(readInteractive(dir, 'hyperframes'), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un état interactif de n’importe quel moteur fige le storyboard', () => {
  for (const engine of ['hyperframes', 'brag', 'raea']) {
    const dir = tmp();
    try {
      assert.equal(isFrozen(dir), false);
      writeInteractive(dir, { status: 'rendering' }, engine);
      assert.equal(isFrozen(dir), true, engine);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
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
