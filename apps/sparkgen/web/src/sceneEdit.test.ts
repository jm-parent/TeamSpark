import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSceneDirty, regenerateBlockReason, saveStatusLabel } from './sceneEdit.ts';

const saved = { description: 'Plan large', duree: 5, palette: ['#111111'] };

test('une scène identique à la version enregistrée n’est pas modifiée', () => {
  assert.equal(isSceneDirty(saved, { description: 'Plan large', duree: 5, palette: ['#111111'] }), false);
});

test('la description est comparée après suppression des espaces de bord', () => {
  assert.equal(isSceneDirty(saved, { description: '  Plan large  ', duree: 5, palette: ['#111111'] }), false);
});

test('une durée, une description ou une couleur modifiée rend la scène modifiée', () => {
  assert.equal(isSceneDirty(saved, { description: 'Autre', duree: 5, palette: ['#111111'] }), true);
  assert.equal(isSceneDirty(saved, { description: 'Plan large', duree: 6, palette: ['#111111'] }), true);
  assert.equal(isSceneDirty(saved, { description: 'Plan large', duree: 5, palette: ['#222222'] }), true);
});

test('une palette absente équivaut à une palette vide', () => {
  assert.equal(isSceneDirty({ description: 'a', duree: 3 }, { description: 'a', duree: 3, palette: [] }), false);
});

test('la raison de blocage de la régénération suit l’état de la scène', () => {
  assert.match(regenerateBlockReason(true, true) ?? '', /Appliquez/);
  assert.match(regenerateBlockReason(false, false) ?? '', /génération/);
  assert.equal(regenerateBlockReason(false, true), null);
});

test('le libellé d’état explique ce qui reste à faire', () => {
  assert.match(saveStatusLabel(true, true) ?? '', /appliquer/i);
  assert.match(saveStatusLabel(false, false) ?? '', /génération/);
  assert.equal(saveStatusLabel(false, true), null);
});
