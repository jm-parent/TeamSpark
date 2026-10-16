import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildRenderPrompt, checkVideo } from './render.mjs';

const storyboard = {
  options: { ton: 'sobre', langue: 'fr', logo: 'ai', imageUsage: 40 },
  scenes: [
    { id: 's1', titre: 'Intro', duree: 10, message: 'Le problème', texte_ecran: 'Constat', visuel: { type: 'aucun' } },
    { id: 's2', titre: 'Suite', duree: 20, message: 'La solution', texte_ecran: 'Réponse', visuel: { type: 'image', source: 'slide-3' } },
  ],
};

test('le prompt liste les scènes dans l’ordre avec leur durée et traite le storyboard comme un contrat', () => {
  const prompt = buildRenderPrompt(storyboard);
  assert.ok(prompt.indexOf('[s1]') < prompt.indexOf('[s2]'));
  assert.match(prompt, /30 secondes/);
  assert.match(prompt, /10 s\./);
  assert.match(prompt, /Ne re-planifie pas/);
  assert.match(prompt, /slide-3/);
});

test('checkVideo refuse une vidéo absente ou vide, accepte un fichier non vide', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sg-render-'));
  try {
    assert.throws(() => checkVideo(dir), /pas été produite/);
    writeFileSync(join(dir, 'video.mp4'), '');
    assert.throws(() => checkVideo(dir), /pas été produite/);
    writeFileSync(join(dir, 'video.mp4'), 'mp4');
    assert.doesNotThrow(() => checkVideo(dir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
