import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNarratorPrompt, parseNarration } from './narrator.mjs';

test('la réponse du modèle devient des phrases propres, bornées au nombre de lignes envoyées', () => {
  const raw = 'Voici : ["Je lis le README.", "  Bon,\\n maintenant je cherche des images.  ", "x", "en trop"]';
  assert.deepEqual(parseNarration(raw, 3), ['Je lis le README.', 'Bon, maintenant je cherche des images.', 'x']);
});

test('une réponse invalide ne produit aucune phrase', () => {
  assert.deepEqual(parseNarration('désolé, pas de JSON', 2), []);
  assert.deepEqual(parseNarration(undefined, 2), []);
});

test('le prompt numérote les lignes et demande autant de phrases', () => {
  const p = buildNarratorPrompt(['→ view {"path":"a.png"}', '← view ok']);
  assert.match(p, /2 chaînes/);
  assert.match(p, /1\. → view/);
});
