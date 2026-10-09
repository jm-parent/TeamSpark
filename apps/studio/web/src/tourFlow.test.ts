import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formValues, hostOf, markdownRequest, pickShots, storyboard } from './tourFlow.ts';

const analysis = {
  description: 'Un outil de rapports',
  audience: 'Équipes ventes',
  useCase: '1. Se connecter',
  features: '- Rapports',
  stepLabels: ['Connexion', 'Tableau de bord'],
  interpretation: 'Un outil simple.',
  shots: [{ id: 's09', caption: 'Rapport', reason: 'résultat' }, { id: 'zzz', caption: 'inconnue', reason: '' }, { id: 's04', caption: '', reason: '' }],
  sequences: [{ title: 'Accroche', description: 'Le tableau de bord' }, { title: 'Résultat', description: '' }],
};

test('storyboard : une ligne numérotée par séquence', () => {
  assert.equal(storyboard(analysis.sequences), '1. Accroche — Le tableau de bord\n2. Résultat');
  assert.equal(storyboard([]), '');
});

test('hostOf : nom d\'hôte ou chaîne vide', () => {
  assert.equal(hostOf('https://app.example.com/x'), 'app.example.com');
  assert.equal(hostOf('pas une url'), '');
});

test('pickShots : propositions connues, repli sur les premières captures, 8 au plus', () => {
  assert.deepEqual(pickShots(analysis, ['s04', 's09']), [{ id: 's09', caption: 'Rapport' }, { id: 's04', caption: '' }]);
  const many = Array.from({ length: 12 }, (_, i) => `c${i}`);
  assert.deepEqual(pickShots({ ...analysis, shots: [] }, many), many.slice(0, 8).map((id) => ({ id, caption: '' })));
  const proposed = many.map((id) => ({ id, caption: id, reason: '' }));
  assert.equal(pickShots({ ...analysis, shots: proposed }, many).length, 8);
  assert.deepEqual(pickShots({ ...analysis, shots: [{ id: 'zzz', caption: 'x', reason: '' }] }, ['a']), [{ id: 'a', caption: '' }]);
});

test('formValues et markdownRequest reprennent l\'analyse', () => {
  assert.deepEqual(formValues(analysis, 'app.example.com'), {
    title: 'app.example.com',
    description: 'Un outil de rapports',
    useCase: '1. Se connecter',
    audience: 'Équipes ventes',
    features: '- Rapports',
  });
  assert.deepEqual(markdownRequest(analysis, 'app.example.com'), {
    title: 'app.example.com',
    context: 'Un outil de rapports',
    interpretation: 'Un outil simple.',
    labels: ['Connexion', 'Tableau de bord'],
  });
});