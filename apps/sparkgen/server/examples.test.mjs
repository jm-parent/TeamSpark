import { test } from 'node:test';
import assert from 'node:assert/strict';
import { METEO_EXAMPLE, EMBRANCHEMENTS_EXAMPLE } from './examples.mjs';
import { validateStoryboard } from './storyboard.mjs';
import { planStory } from './interactive.mjs';

test('l’exemple météo est un storyboard valide, avec un choix Oui / Non vers 2a et 2b', () => {
  const result = validateStoryboard(METEO_EXAMPLE);
  assert.equal(result.ok, true, result.errors?.join(' / '));

  const interactive = METEO_EXAMPLE.scenes.find((s) => s.type === 'interactive');
  assert.deepEqual(interactive.choix.map((c) => [c.libelle, c.cible]), [['Oui', 's2a'], ['Non', 's2b']]);
  for (const choix of interactive.choix) assert.ok(interactive.html.includes(`>${choix.libelle}</div>`), `libellé « ${choix.libelle} » absent de la maquette`);
});

test('le plan interactif de l’exemple relie les deux branches', () => {
  assert.doesNotThrow(() => planStory({ scenes: METEO_EXAMPLE.scenes }));
});

test('l’exemple à embranchements : un choix vers deux branches de deux scènes, chacune finie par sa fin', () => {
  const result = validateStoryboard(EMBRANCHEMENTS_EXAMPLE);
  assert.equal(result.ok, true, result.errors?.join(' / '));
  assert.doesNotThrow(() => planStory({ scenes: EMBRANCHEMENTS_EXAMPLE.scenes }));

  const byId = new Map(EMBRANCHEMENTS_EXAMPLE.scenes.map((s) => [s.id, s]));
  const choix = byId.get('s3');
  assert.equal(choix.type, 'interactive');
  assert.deepEqual(choix.choix.map((c) => c.cible), ['s4a', 's4b']);
  for (const { cible } of choix.choix) {
    const first = byId.get(cible);
    const end = byId.get(first.suivant);
    assert.ok(end, `la branche ${cible} ne mène à aucune scène`);
    assert.equal(end.suivant, null, `la branche ${cible} ne se termine pas par une fin`);
  }
});
