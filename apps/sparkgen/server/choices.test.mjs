import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSceneHtmlPrompt } from './prompts.mjs';
import { measureChoices } from './video.mjs';

const storyboard = {
  theme: { nom: 'Test', ambiance: 'sobre', couleurs: ['#000'] },
  scenes: [
    { titre: 'Question', duree: 5, description: 'Une question', animation: 'fondu', type: 'interactive', choix: [{ libelle: "Oui, j'ai adoré", cible: null }, { libelle: 'Non, pas vraiment', cible: null }] },
  ],
};

test('la maquette d’une scène interactive reçoit les libellés exacts des choix', () => {
  const prompt = buildSceneHtmlPrompt({ storyboard, index: 0 });
  assert.ok(prompt.includes("« Oui, j'ai adoré »"));
  assert.ok(prompt.includes('« Non, pas vraiment »'));
});

test('measureChoices accepte une apostrophe typographique dans le DOM', () => {
  const rect = { left: 128, top: 72, width: 256, height: 72 };
  const element = (text) => ({ textContent: text, getBoundingClientRect: () => rect });
  const elements = [element("Oui, j’ai adoré"), element('Non, pas vraiment')];
  globalThis.document = { body: { querySelectorAll: () => elements } };
  try {
    const zones = measureChoices(["Oui, j'ai adoré", 'Non, pas vraiment']);
    assert.deepEqual(zones, [
      { x: 10, y: 10, w: 20, h: 10 },
      { x: 10, y: 10, w: 20, h: 10 },
    ]);
  } finally {
    delete globalThis.document;
  }
});
