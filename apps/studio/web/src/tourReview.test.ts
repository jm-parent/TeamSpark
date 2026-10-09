import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_SHOTS,
  addBlur,
  defaultEdits,
  dragToRect,
  initialShots,
  maskableInputs,
  removeBlur,
  reviewRequest,
  selected,
  setCaption,
  setLabel,
  toggleMasked,
  toggleRemoved,
  toggleShot,
} from './tourReview.ts';

const steps = [
  { title: 'Connexion', url: 'https://a.example.com/login', actions: ['saisie dans « Email » : demo@example.com', 'saisie dans « Mot de passe » (valeur masquée)', 'clic sur « Se connecter »'], actionEvents: [1, 2, 3], shots: [], events: [0, 1, 2, 3] },
  { title: 'Tableau de bord', url: 'https://a.example.com/dashboard', actions: ['clic sur « Nouveau rapport »'], actionEvents: [5], shots: ['s04'], events: [4, 5] },
];
const events = [
  { type: 'navigate' },
  { type: 'input', value: 'demo@example.com', field: { label: 'Email', kind: 'email' } },
  { type: 'input', masked: true, field: { label: 'Mot de passe', kind: 'password' } },
  { type: 'click' },
  { type: 'navigate' },
  { type: 'click' },
];
const analysis = {
  description: '',
  audience: '',
  useCase: '',
  features: '',
  stepLabels: ['Se connecter', ''],
  interpretation: 'Un outil.',
  shots: [{ id: 's09', caption: 'Rapport', reason: '' }, { id: 'zzz', caption: 'inconnue', reason: '' }],
  sequences: [],
};

test('defaultEdits : libellé de l\'analyse, sinon titre de l\'étape', () => {
  assert.deepEqual(defaultEdits(steps, analysis), { labels: ['Se connecter', 'Tableau de bord'], removedSteps: [], maskedEvents: [] });
  assert.deepEqual(defaultEdits(steps).labels, ['Connexion', 'Tableau de bord']);
});

test('toggleRemoved, toggleMasked et setLabel : listes triées, sans modifier l\'entrée', () => {
  const base = defaultEdits(steps);
  const a = toggleRemoved(toggleRemoved(base, 1), 0);
  assert.deepEqual(a.removedSteps, [0, 1]);
  assert.deepEqual(toggleRemoved(a, 1).removedSteps, [0]);
  assert.deepEqual(base.removedSteps, []);
  assert.deepEqual(toggleMasked(toggleMasked(base, 6), 1).maskedEvents, [1, 6]);
  assert.deepEqual(toggleMasked(toggleMasked(base, 1), 1).maskedEvents, []);
  assert.deepEqual(setLabel(base, 1, 'Résultat').labels, ['Connexion', 'Résultat']);
  assert.deepEqual(base.labels, ['Connexion', 'Tableau de bord']);
});

test('maskableInputs : saisies non masquées et non vides, avec leur index d\'événement', () => {
  assert.deepEqual(maskableInputs(steps[0], events), [{ event: 1, label: 'Email', value: 'demo@example.com' }]);
  assert.deepEqual(maskableInputs(steps[1], events), []);
});

test('reviewRequest : corps attendu par POST /api/tours/:id/markdown', () => {
  const edits = { labels: ['A', 'B'], removedSteps: [1], maskedEvents: [1] };
  assert.deepEqual(reviewRequest(edits, { title: 'T', context: 'C', interpretation: 'I' }), {
    title: 'T',
    context: 'C',
    interpretation: 'I',
    labels: ['A', 'B'],
    removedSteps: [1],
    maskedEvents: [1],
  });
});

test('initialShots : propositions connues de l\'analyse, sinon les 8 premières, dans l\'ordre du parcours', () => {
  assert.deepEqual(initialShots(['s04', 's09'], analysis), [
    { id: 's04', checked: false, caption: '', blurs: [] },
    { id: 's09', checked: true, caption: 'Rapport', blurs: [] },
  ]);
  const ids = Array.from({ length: 10 }, (_, i) => `c${i}`);
  const byDefault = initialShots(ids);
  assert.equal(byDefault.filter((s) => s.checked).length, MAX_SHOTS);
  assert.deepEqual(byDefault.slice(0, 8).every((s) => s.checked), true);
  assert.equal(initialShots(['a'], { ...analysis, shots: [{ id: 'zzz', caption: 'x', reason: '' }] })[0].checked, true);
});

test('toggleShot : jamais plus de 8 captures cochées', () => {
  const all = initialShots(Array.from({ length: 10 }, (_, i) => `c${i}`));
  assert.equal(toggleShot(all, 'c8').filter((s) => s.checked).length, MAX_SHOTS);
  assert.equal(toggleShot(all, 'c8').find((s) => s.id === 'c8')?.checked, false);
  const fewer = toggleShot(all, 'c0');
  assert.equal(fewer.find((s) => s.id === 'c0')?.checked, false);
  assert.equal(toggleShot(fewer, 'c8').find((s) => s.id === 'c8')?.checked, true);
});

test('légende, flous et sélection : modifications ciblées sur une capture', () => {
  const base = initialShots(['a', 'b']);
  const rect = { x: 0.1, y: 0.1, w: 0.2, h: 0.2 };
  const edited = addBlur(addBlur(setCaption(base, 'b', 'Résultat'), 'b', rect), 'b', { ...rect, x: 0.5 });
  assert.equal(edited[1].caption, 'Résultat');
  assert.equal(edited[1].blurs.length, 2);
  assert.deepEqual(removeBlur(edited, 'b', 0)[1].blurs, [{ ...rect, x: 0.5 }]);
  assert.deepEqual(edited[0], base[0]);
  assert.deepEqual(selected(toggleShot(base, 'a')).map((s) => s.id), ['b']);
});

test('dragToRect : normalise, borne à l\'image et ignore les zones trop petites', () => {
  const box = { width: 200, height: 100 };
  assert.deepEqual(dragToRect({ x: 100, y: 25 }, { x: 50, y: 75 }, box), { x: 0.25, y: 0.25, w: 0.25, h: 0.5 });
  assert.deepEqual(dragToRect({ x: -50, y: -10 }, { x: 300, y: 200 }, box), { x: 0, y: 0, w: 1, h: 1 });
  assert.equal(dragToRect({ x: 10, y: 10 }, { x: 12, y: 80 }, box), undefined);
  assert.equal(dragToRect({ x: 10, y: 10 }, { x: 80, y: 11 }, box), undefined);
  assert.equal(dragToRect({ x: 0, y: 0 }, { x: 10, y: 10 }, { width: 0, height: 0 }), undefined);
  assert.equal(dragToRect({ x: NaN, y: 0 }, { x: 100, y: 50 }, box), undefined);
});