import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPalette, isZone, themeErrors, validateStoryboard } from './storyboard.mjs';
import { scene, storyboard } from './storyboard.fixture.mjs';

test('un storyboard v2 valide est accepté, avec ou sans html', () => {
  assert.equal(validateStoryboard(storyboard()).ok, true);
  assert.equal(validateStoryboard(storyboard([scene('s1', { html: '<div></div>' })])).ok, true);
});

test('le design du thème est optionnel, mais ses champs sont fermés', () => {
  const withDesign = (design) => ({ ...storyboard(), theme: { ...storyboard().theme, design } });
  assert.equal(themeErrors(storyboard().theme).length, 0);
  assert.equal(validateStoryboard(withDesign({ typographie: 'serif', formes: 'arrondies', mouvement: 'ludique', densite: 'aeree' })).ok, true);
  assert.equal(validateStoryboard(withDesign({ typographie: 'serif' })).ok, true);
  assert.equal(validateStoryboard(withDesign({ typographie: 'comic' })).ok, false);
  assert.equal(validateStoryboard(withDesign({ couleur: 'rouge' })).ok, false);
  assert.equal(validateStoryboard(withDesign('serif')).ok, false);
  assert.match(themeErrors({ ...storyboard().theme, design: { densite: 'vide' } }).join(), /densite/);
});

test('chaque règle violée est signalée', () => {
  const bad = storyboard([scene('s1', { duree: 4 }), scene('s1', { titre: ' ', animation: '' })]);
  bad.theme.couleurs = [];
  const { ok, errors } = validateStoryboard({ ...bad, version: 1 });
  assert.equal(ok, false);
  const text = errors.join('\n');
  for (const part of ['version', 'couleurs', 'entre 5 et 60', 'déjà utilisé', 'titre obligatoire', 'animation obligatoire'])
    assert.match(text, new RegExp(part));
});

test('une palette accepte 0 à 2 couleurs #rrggbb et rien d’autre', () => {
  assert.equal(isPalette([]), true);
  assert.equal(isPalette(['#ff0000']), true);
  assert.equal(isPalette(['#FF0000', '#00ff00']), true);
  assert.equal(isPalette(['#ff0000', '#00ff00', '#0000ff']), false);
  assert.equal(isPalette(['red']), false);
  assert.equal(isPalette(['#f00']), false);
  assert.equal(isPalette('#ff0000'), false);
  assert.equal(validateStoryboard(storyboard([scene('s1', { palette: ['#ff0000'] })])).ok, true);
  assert.equal(validateStoryboard(storyboard([scene('s1', { palette: ['bleu'] })])).ok, false);
});


test('bornes : 1 à 12 scènes, 360 s au total, html plafonné', () => {
  assert.equal(validateStoryboard(storyboard([])).ok, false);
  assert.equal(validateStoryboard(storyboard(Array.from({ length: 13 }, (_, i) => scene(`s${i}`)))).ok, false);
  const long = Array.from({ length: 7 }, (_, i) => scene(`s${i}`, { duree: 60 }));
  assert.match(validateStoryboard(storyboard(long)).errors.join(), /Durée totale de 420 s/);
  assert.equal(validateStoryboard(storyboard([scene('s1', { html: 'x'.repeat(30_001) })])).ok, false);
});

test('un choix interactif peut rester non relié (cible null)', () => {
  const choix = [{ libelle: 'A', cible: null }, { libelle: 'B', cible: null }];
  assert.equal(validateStoryboard(storyboard([scene('s1', { type: 'interactive', choix })])).ok, true);
  assert.equal(validateStoryboard(storyboard([scene('s1', { type: 'interactive', choix: [{ libelle: 'A', cible: '' }, { libelle: 'B', cible: null }] })])).ok, false);
});

test('une zone de bouton est un rectangle en % du cadre, dans les bornes', () => {
  assert.equal(isZone({ x: 10, y: 40, w: 20, h: 15 }), true);
  assert.equal(isZone({ x: 0, y: 0, w: 100, h: 100 }), true);
  assert.equal(isZone({ x: -1, y: 0, w: 20, h: 15 }), false);
  assert.equal(isZone({ x: 10, y: 40, w: 0, h: 15 }), false);
  assert.equal(isZone({ x: 10, y: 40, w: 20 }), false);
});

test('une scène interactive refuse une zone de bouton invalide', () => {
  const choix = [{ libelle: 'A', cible: null, zone: { x: 150, y: 0, w: 20, h: 10 } }, { libelle: 'B', cible: null }];
  assert.equal(validateStoryboard(storyboard([scene('s1', { type: 'interactive', choix })])).ok, false);
  choix[0].zone = { x: 10, y: 40, w: 20, h: 15 };
  assert.equal(validateStoryboard(storyboard([scene('s1', { type: 'interactive', choix })])).ok, true);
});
