import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { BRAG_MP4, BRAG_OUTPUT, bragPrompt } from './brag.mjs';

const jobDir = join('data', 'job-1');
const skillPath = join('skills', 'brag');
const scenes = [
  { titre: 'Accroche', duree: 8 },
  { titre: 'Chiffres', duree: 12 },
  { titre: 'Fin', duree: 10 },
];

test('Brag : le prompt impose le skill brag, les durées, l\'ordre et le fichier de sortie', () => {
  const prompt = bragPrompt({ jobDir, scenes, skillPath });
  assert.ok(prompt.includes(join(skillPath, 'SKILL.md')));
  assert.match(prompt, /Durée totale : 30 s/);
  assert.match(prompt, /1\. Accroche — 8 s\n {2}2\. Chiffres — 12 s\n {2}3\. Fin — 10 s/);
  assert.ok(prompt.includes(join(jobDir, BRAG_OUTPUT, BRAG_MP4)));
  assert.equal(BRAG_MP4, 'brag.mp4');
  assert.equal(BRAG_OUTPUT, 'brag');
});

test('Brag : le storyboard est la seule source, sans audio ni dépôt à inspecter', () => {
  const prompt = bragPrompt({ jobDir, scenes, skillPath });
  assert.ok(prompt.includes(join(jobDir, 'storyboard.json')));
  assert.match(prompt, /ne cherche ni README, ni dépôt/);
  assert.match(prompt, /Pas de voix, pas de musique/);
  assert.match(prompt, /Format paysage 1280x720/);
});

test('Brag : le thème dirige le style, absent sans thème', () => {
  const theme = { nom: 'Océan', ambiance: 'calme', couleurs: ['#0a2540', '#ffd166'] };
  assert.match(bragPrompt({ jobDir, scenes: [{ titre: 'A', duree: 5 }], theme, skillPath }), /Respecte ces couleurs/);
  assert.doesNotMatch(bragPrompt({ jobDir, scenes: [{ titre: 'A', duree: 5 }], skillPath }), /Respecte ces couleurs/);
});
