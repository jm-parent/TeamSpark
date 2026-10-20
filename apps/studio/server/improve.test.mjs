import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOCUS_MAX, buildImprovePrompt, cleanImproved } from './improve.mjs';

test("le prompt contient l'intention et le contexte renseigné seulement", () => {
  const p = buildImprovePrompt({ focus: 'montrer le dashboard', title: 'Mon outil', description: '', useCase: '', tone: 'cinématique' });
  assert.match(p, /<intention>montrer le dashboard<\/intention>/);
  assert.match(p, /Titre : Mon outil/);
  assert.match(p, /Ton : cinématique/);
  assert.doesNotMatch(p, /Description :/);
});

test('sans intention : le prompt demande une génération depuis le contexte, dans la langue choisie', () => {
  const p = buildImprovePrompt({ focus: '', title: 'Mon outil', language: 'en' });
  assert.doesNotMatch(p, /<intention>/);
  assert.match(p, /propose un brief/);
  assert.match(p, /anglais/);
  assert.match(buildImprovePrompt({ focus: 'x', title: 't' }), /français/);
});

test('la durée cible apparaît dans le prompt seulement si elle est fournie', () => {
  assert.match(buildImprovePrompt({ focus: 'x', duration: 30 }), /Durée visée : 30 secondes/);
  assert.doesNotMatch(buildImprovePrompt({ focus: 'x' }), /Durée visée/);
});

test('nettoyage : retire les balises de code, rogne et limite la taille', () => {
  assert.equal(cleanImproved('```text\n1. Scène\n```'), '1. Scène');
  assert.equal(cleanImproved('  ok  '), 'ok');
  assert.equal(cleanImproved('x'.repeat(FOCUS_MAX + 50)).length, FOCUS_MAX);
  assert.equal(cleanImproved(undefined), '');
});
