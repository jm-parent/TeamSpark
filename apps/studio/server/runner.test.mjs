import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as runner from './runner.mjs';
import { FOUNDRY_TOKEN } from './foundry.mjs';

test('applyStep : la fiche passe après le rendu et se valide à sa fin', () => {
  const steps = ['plan', 'video-compose', 'video-render', 'fiche', 'package'].map((id) => ({ id, state: 'todo' }));
  const byId = (id) => steps.find((s) => s.id === id).state;

  let cursor = runner.applyStep(steps, -1, 'plan');
  assert.equal(cursor, 0);
  cursor = runner.applyStep(steps, cursor, 'video-render');
  assert.equal(cursor, 2);
  cursor = runner.applyStep(steps, cursor, 'fiche');
  assert.equal(cursor, 3);
  assert.equal(byId('video-render'), 'done');
  assert.equal(byId('fiche'), 'running');
  cursor = runner.applyStep(steps, cursor, 'fiche', { done: true });
  assert.equal(cursor, 3);
  assert.equal(byId('fiche'), 'done');
  assert.equal(runner.applyStep(steps, cursor, 'plan'), 3, 'le curseur ne recule jamais');
  assert.equal(byId('package'), 'todo');
});

test('publicView exposes usage without exposing job secrets', () => {
  const usage = {
    calls: 2,
    inputTokens: 1200,
    outputTokens: 300,
    tokensComplete: true,
    aiu: { value: 0.25, complete: true },
    apiEstimate: { eur: 0.01, complete: true, missingModels: [] },
  };
  const view = runner.publicView({
    id: 'job-1',
    status: 'done',
    steps: [],
    log: [],
    brief: { title: 'Demo' },
    token: 'secret',
    usage,
  });

  assert.deepEqual(view.usage, usage);
  assert.equal('token' in view, false);
});

test('createJob : un prepare qui échoue met le job en erreur sans lancer le worker', async () => {
  const job = runner.createJob({
    id: 'prep-fail',
    owner: 'u1',
    token: 'secret',
    brief: { title: 'Deck' },
    kind: 'analyze',
    steps: [{ id: 'convert', label: 'Conversion' }, { id: 'analyse', label: 'Analyse' }],
    prepare: async () => {
      throw new Error('Conversion indisponible sur ce serveur.');
    },
  });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(job.status, 'error');
  assert.equal(job.error, 'Conversion indisponible sur ce serveur.');
  assert.equal('token' in job, false);
  assert.deepEqual(job.steps.map((s) => s.id), ['convert', 'analyse']);
});


test('activeJobs : une génération vidéo en cours est listée pour son propriétaire seulement', async () => {
  const job = runner.createJob({
    id: 'live-1',
    owner: 'u1',
    token: 'secret',
    brief: { title: 'En cours', logoMode: 'none' },
    prepare: () => new Promise((_, reject) => setTimeout(() => reject(new Error('stop')), 150)),
  });
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(runner.activeJobs('u1').map((j) => [j.id, j.status, j.title]), [['live-1', 'running', 'En cours']]);
  assert.deepEqual(runner.activeJobs('autre'), []);
  assert.equal(runner.hasJob('live-1'), true);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(job.status, 'error');
  assert.deepEqual(runner.activeJobs('u1'), []);
});

test('429 : message de quota clair, les autres erreurs sont inchangées', () => {
  assert.match(runner.quotaReached('Génération incomplète : 429 Too Many Requests'), /Quota du modèle/);
  assert.match(runner.quotaReached('rate limit exceeded'), /Quota du modèle/);
  assert.equal(runner.quotaReached('Délai dépassé.'), undefined);
  assert.equal(runner.quotaReached(undefined), undefined);
});

test('Foundry : au plus FOUNDRY_MAX_RUNNING jobs à la fois, sans bloquer les autres moteurs', async () => {
  const held = () => new Promise((_, reject) => setTimeout(() => reject(new Error('fin du test')), 200));
  const make = (id, token) => runner.createJob({ id, owner: 'f1', token, brief: { title: id, logoMode: 'none' }, prepare: held });
  const foundry = ['fx-1', 'fx-2', 'fx-3', 'fx-4'].map((id) => make(id, FOUNDRY_TOKEN));
  const copilot = make('cp-1', 'gho_test');

  assert.deepEqual(foundry.map((j) => j.status), ['running', 'running', 'running', 'queued']);
  assert.equal(copilot.status, 'running');
  await new Promise((r) => setTimeout(r, 260));
  assert.equal(foundry[3].status, 'running', 'le job en attente part dès qu’une place se libère');
});

test('summarizeUsage aggregates tokens, Copilot AIUs, and API estimates by model', () => {
  assert.equal(typeof runner.summarizeUsage, 'function');

  const usage = runner.summarizeUsage([
    { model: 'gpt-6-luna', inputTokens: 1_000_000, outputTokens: 2_000_000, copilotUsage: { totalNanoAiu: 250_000_000 } },
    { model: 'claude-sonnet-5.5', inputTokens: 1_000, outputTokens: 2_000, copilotUsage: { totalNanoAiu: 250_000_000 } },
  ]);

  assert.equal(usage.calls, 2);
  assert.equal(usage.inputTokens, 1_001_000);
  assert.equal(usage.outputTokens, 2_002_000);
  assert.equal(usage.totalTokens, 3_003_000);
  assert.equal(usage.tokensComplete, true);
  assert.deepEqual(usage.aiu, { value: 0.5, complete: true });
  assert.ok(Math.abs(usage.apiEstimate.eur - 0.99858) < 1e-12);
  assert.equal(usage.apiEstimate.complete, true);
  assert.deepEqual(usage.apiEstimate.missingModels, []);
});

test('summarizeUsage marks missing counters and unsupported model prices as partial', () => {
  assert.equal(typeof runner.summarizeUsage, 'function');

  const usage = runner.summarizeUsage([
    { model: 'gpt-6-luna', inputTokens: 100, outputTokens: 20, copilotUsage: { totalNanoAiu: 50_000_000 } },
    { model: 'model-not-in-rate-card', inputTokens: 200 },
    { model: 'constructor', inputTokens: 50, outputTokens: 50 },
  ]);

  assert.equal(usage.inputTokens, 350);
  assert.equal(usage.outputTokens, 70);
  assert.equal(usage.totalTokens, 420);
  assert.equal(usage.tokensComplete, false);
  assert.deepEqual(usage.aiu, { value: 0.05, complete: false });
  assert.ok(Math.abs(usage.apiEstimate.eur - 0.0000178) < 1e-12);
  assert.equal(usage.apiEstimate.complete, false);
  assert.deepEqual(usage.apiEstimate.missingModels, ['model-not-in-rate-card', 'constructor']);
});

test('atAccountLimit : plafond par compte, sans effet sur les autres comptes', () => {
  const pending = () => new Promise(() => {});
  const start = (i) => runner.createJob({ id: `cap-${i}`, owner: 'cap', token: 'secret', brief: { title: 'Cap' }, kind: 'analyze', steps: [{ id: 'analyse', label: 'Analyse' }], prepare: pending });
  for (let i = 0; i < 4; i++) start(i);
  assert.equal(runner.atAccountLimit('cap'), false);
  start(4);
  assert.equal(runner.atAccountLimit('cap'), true);
  assert.equal(runner.atAccountLimit('autre'), false);
});