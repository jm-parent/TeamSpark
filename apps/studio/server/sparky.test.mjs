import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXT_MAX, buildAdvicePrompt, cleanContext, parseAdvice } from './sparky.mjs';

test('le contexte est réduit aux listes blanches', () => {
  const c = cleanContext({ step: 'drop table', filled: ['title', 'secret', 3, 'title'], targets: ['next', '<x>'], lastError: ' ' + 'e'.repeat(500), titre: 'Mon projet confidentiel' });
  assert.deepEqual(c, { step: 'choice', filled: ['title'], targets: ['next'], lastError: 'e'.repeat(200) });
  assert.deepEqual(cleanContext(undefined), { step: 'choice', filled: [], targets: [], lastError: '' });
});

test("le prompt décrit l'état sans contenu saisi", () => {
  const p = buildAdvicePrompt(cleanContext({ step: 'essential', filled: ['title'], targets: ['description', 'next'], lastError: 'Titre manquant' }));
  assert.match(p, /<etape>Informations essentielles<\/etape>/);
  assert.match(p, /<champs_remplis>title \(Titre\)<\/champs_remplis>/);
  assert.match(p, /description \(champ « Description »\)/);
  assert.match(p, /<derniere_erreur>Titre manquant<\/derniere_erreur>/);
});

test('le prompt liste les champs requis manquants et les facultatifs vides', () => {
  const p = buildAdvicePrompt(cleanContext({ step: 'essential', filled: ['title', 'audience'] }));
  assert.match(p, /<champs_requis_manquants>description \(Description\), useCase \(Cas d'usage\)<\/champs_requis_manquants>/);
  assert.match(p, /<champs_facultatifs_vides>(?!.*audience).*features \(Fonctionnalités clés\)/);
  const complete = buildAdvicePrompt(cleanContext({ step: 'essential', filled: ['title', 'description', 'useCase'] }));
  assert.match(complete, /<champs_requis_manquants>aucun<\/champs_requis_manquants>/);
});

test('la réponse est analysée : cible validée, markdown retiré, texte borné', () => {
  assert.deepEqual(parseAdvice('Voici : {"text":"Remplissez le **titre**.","target":"title"} ok', ['title']), { text: 'Remplissez le titre.', target: 'title' });
  assert.equal(parseAdvice('{"text":"x","target":"ailleurs"}', ['title']).target, null);
  assert.deepEqual(parseAdvice('Juste du texte', ['title']), { text: 'Juste du texte', target: null });
  assert.equal(parseAdvice(`{"text":"${'a'.repeat(500)}","target":null}`).text.length, TEXT_MAX);
  assert.equal(parseAdvice(undefined).text, '');
});
