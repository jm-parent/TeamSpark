import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blendedEurPerMillion, estimateEur, estimateTokens, ratesFor } from './pricing.mjs';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('blendedEurPerMillion pondère 90 % entrée / 10 % sortie et convertit en €', () => {
  near(blendedEurPerMillion('claude-sonnet-5.5'), (0.9 * 2 + 0.1 * 10) * 0.89);
  assert.equal(blendedEurPerMillion('modele-inconnu'), undefined);
  assert.equal(ratesFor('constructor'), undefined);
});

test('estimateTokens suit la durée, le logo IA et l’analyse', () => {
  near(estimateTokens({ duration: 20 }), 1_400_000);
  near(estimateTokens({ duration: 60 }), 4_200_000);
  near(estimateTokens({ duration: 20, logoAi: true }), 1_470_000);
  near(estimateTokens({ duration: 20, analysis: true }), 2_000_000);
});

test('estimateEur renvoie une fourchette ±30 %', () => {
  const e = estimateEur('claude-haiku-5.5', { duration: 20 });
  near(e.eur, 1.4 * (0.9 * 0.1 + 0.1 * 0.5) * 0.89);
  near(e.low, e.eur * 0.7);
  near(e.high, e.eur * 1.3);
  assert.equal(estimateEur('modele-inconnu', { duration: 20 }), undefined);
});
