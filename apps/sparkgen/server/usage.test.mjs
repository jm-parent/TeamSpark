import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { averagesOf, buildRecord, createUsageStore, summarizeUsage, toCsv } from './usage.mjs';

const dir = mkdtempSync(join(tmpdir(), 'sparkgen-usage-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('le résumé ignore les compteurs invalides et regroupe par nature d’étape', () => {
  const s = summarizeUsage([
    { step: 'plan', inputTokens: 10, outputTokens: 4, totalNanoAiu: 1_000_000_000 },
    { step: 'scene-1', inputTokens: 5, outputTokens: 'x', totalNanoAiu: undefined },
    { step: 'scene-2', inputTokens: 5, outputTokens: 1, totalNanoAiu: 500_000_000 },
  ]);
  assert.equal(s.calls, 3);
  assert.equal(s.aiuCalls, 2);
  assert.equal(s.inputTokens, 20);
  assert.equal(s.outputTokens, 5);
  assert.equal(s.aiu, 1.5);
  assert.equal(s.byStep.scene.calls, 2);
  assert.equal(s.byStep.plan.aiu, 1);
});

test('les moyennes séparent amélioration, création (étape plan) et coût par numéro de scène', () => {
  const storyboard = (events) => buildRecord({ id: 's', account: '1', login: 'a', kind: 'storyboard', status: 'done', events });
  const records = [
    storyboard([
      { step: 'plan', totalNanoAiu: 2_000_000_000 },
      { step: 'scene-1', totalNanoAiu: 1_000_000_000 },
      { step: 'scene-2', totalNanoAiu: 3_000_000_000 },
    ]),
    storyboard([
      { step: 'plan', totalNanoAiu: 4_000_000_000 },
      { step: 'scene-1', totalNanoAiu: 3_000_000_000 },
    ]),
    buildRecord({ id: 'i', account: '1', login: 'a', kind: 'improve', status: 'done', events: [{ step: 'improve', totalNanoAiu: 500_000_000 }] }),
  ];
  const avg = averagesOf(records);
  assert.equal(avg.creation.aiu, 3);
  assert.equal(avg.creation.samples, 2);
  assert.equal(avg.improve.aiu, 0.5);
  assert.equal(avg.improve.samples, 1);
  // Scène 1 : (1 + 3) / 2 appels ; scène 2 : 3 / 1 appel.
  assert.deepEqual(avg.scenes, [
    { scene: 1, aiu: 2, samples: 2 },
    { scene: 2, aiu: 3, samples: 1 },
  ]);
});

test('une génération sans étape plan n’entre pas dans la moyenne de création', () => {
  const r = buildRecord({ id: 'x', account: '1', login: 'a', kind: 'storyboard', status: 'error', events: [{ step: 'scene-1', totalNanoAiu: 1_000_000_000 }] });
  assert.equal(averagesOf([r]).creation.aiu, null);
  assert.equal(averagesOf([r]).creation.samples, 0);
  assert.deepEqual(averagesOf([]).scenes, []);
});

test('les durées moyennes ignorent les générations non chronométrées, avec min, max et séries', () => {
  const at = (day) => new Date(Date.UTC(2026, 0, day)).toISOString();
  const job = (id, day, status, durationMs, timings) => ({
    ...buildRecord({
      id,
      account: '1',
      login: 'a',
      kind: 'storyboard',
      status,
      events: [
        { step: 'plan', totalNanoAiu: 1_000_000_000 },
        { step: 'scene-1', totalNanoAiu: 3_000_000_000 },
      ],
      durationMs,
      timings,
    }),
    endedAt: at(day),
  });
  const records = [
    job('a', 1, 'done', 60_000, { plan: 10_000, 'scene-1': 4_000 }),
    job('b', 2, 'done', 120_000, { plan: 20_000 }),
    job('c', 3, 'error', null, {}),
  ];
  const avg = averagesOf(records);
  assert.equal(avg.creation.samples, 3);
  assert.equal(avg.creation.timed, 2);
  assert.equal(avg.creation.ms, 15_000);
  assert.deepEqual(avg.creation.series.map((p) => p.ms), [10_000, 20_000, null]);
  // Création du storyboard : seulement les jobs terminés (a et b), coût total 4 AIU.
  assert.equal(avg.storyboard.samples, 2);
  assert.equal(avg.storyboard.ms, 90_000);
  assert.equal(avg.storyboard.min, 4);
  assert.equal(avg.storyboard.max, 4);
  // Maquette : une scène par job (y compris le job en erreur, son coût est dépensé), 3 AIU chacune ; une seule est chronométrée.
  assert.equal(avg.maquette.samples, 3);
  assert.equal(avg.maquette.aiu, 3);
  assert.equal(avg.maquette.ms, 4_000);
  assert.equal(avg.maquette.timed, 1);
  assert.deepEqual(avg.improve, { aiu: null, ms: null, msMedian: null, msP90: null, samples: 0, timed: 0, min: null, max: null, series: [] });
});

test('médiane, p90, totaux de storyboards, activité par jour et répartition du temps', () => {
  const at = (day) => new Date(Date.UTC(2026, 0, day)).toISOString();
  const job = (id, day, status, durationMs, timings) => ({
    ...buildRecord({ id, account: '1', login: 'a', kind: 'storyboard', status, events: [{ step: 'plan', totalNanoAiu: 1_000_000_000 }], durationMs, timings }),
    endedAt: at(day),
  });
  const records = [
    job('a', 1, 'done', 10_000, { plan: 4_000, 'scene-1': 2_000, 'scene-2': 4_000 }),
    job('b', 1, 'done', 20_000, { plan: 8_000, 'scene-1': 6_000 }),
    job('c', 2, 'done', 40_000, { plan: 10_000, 'scene-1': 30_000 }),
    job('d', 2, 'error', null, {}),
  ];
  const avg = averagesOf(records);
  // Durées triées : 10, 20, 40 s ; médiane 20 s ; p90 (rang 3 sur 3) 40 s.
  assert.equal(avg.storyboard.msMedian, 20_000);
  assert.equal(avg.storyboard.msP90, 40_000);
  assert.deepEqual(avg.storyboardRuns, { total: 4, done: 3 });
  assert.deepEqual(avg.daily, [
    { day: '2026-01-01', n: 2, done: 2 },
    { day: '2026-01-02', n: 2, done: 1 },
  ]);
  // Plan moyen 7,33 s ; scènes moyennes (6 + 6 + 30) / 3 = 14 s.
  assert.equal(Math.round(avg.breakdown.plan), 7_333);
  assert.equal(avg.breakdown.scenes, 14_000);
  assert.deepEqual(averagesOf([]).storyboardRuns, { total: 0, done: 0 });
  assert.deepEqual(averagesOf([]).daily, []);
  assert.deepEqual(averagesOf([]).breakdown, { plan: null, scenes: null });
});

test('la durée moyenne d’une séquence interactive vient des segments rendus, sans coût', () => {
  const at = (day) => new Date(Date.UTC(2026, 0, day)).toISOString();
  const seq = (id, timings, status = 'done') => ({
    ...buildRecord({ id, account: '1', login: 'a', kind: 'interactive', status, events: [], durationMs: 60_000, timings }),
    endedAt: at(1),
  });
  const records = [
    seq('a', { 'segment-1': 10_000, 'segment-2': 30_000 }),
    seq('b', { 'segment-1': 20_000 }, 'error'),
    seq('c', {}),
  ];
  const avg = averagesOf(records);
  // Trois segments mesurés : 10, 20, 30 s ; moyenne 20 s, médiane 20 s, p90 30 s.
  assert.deepEqual(avg.sequence, { ms: 20_000, msMedian: 20_000, msP90: 30_000, samples: 3 });
  assert.deepEqual(averagesOf([]).sequence, { ms: null, msMedian: null, msP90: null, samples: 0 });
});

test('la série garde les 30 générations les plus récentes et les durées invalides deviennent absentes', () => {
  const records = Array.from({ length: 31 }, (_, i) => ({
    ...buildRecord({ id: `i${i}`, account: '1', login: 'a', kind: 'improve', status: 'done', events: [{ step: 'improve', totalNanoAiu: 1_000_000_000 }], durationMs: 1_000 }),
    endedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
  }));
  const improve = averagesOf(records).improve;
  assert.equal(improve.samples, 31);
  assert.equal(improve.series.length, 30);
  assert.equal(improve.series[0].endedAt, new Date(Date.UTC(2026, 0, 2)).toISOString());

  const sanitized = buildRecord({ id: 'd', account: '1', login: 'a', kind: 'improve', status: 'done', events: [], durationMs: -5, timings: { plan: 'x', 'scene-1': 12.4 } });
  assert.equal(sanitized.durationMs, null);
  assert.deepEqual(sanitized.timings, { 'scene-1': 12 });
});

test('répartition du nombre de scènes prévu par storyboard, plans échoués exclus', () => {
  const gen = (id, scenes) => buildRecord({ id, account: '1', login: 'a', kind: 'storyboard', status: 'done', scenes, events: [] });
  const records = [gen('a', 3), gen('b', 5), gen('c', 3), gen('d', 0)];
  assert.deepEqual(averagesOf(records).plannedScenes, [
    { scenes: 3, count: 2 },
    { scenes: 5, count: 1 },
  ]);
  assert.deepEqual(averagesOf([]).plannedScenes, []);
});

test('le CSV échappe les champs contenant « ; » ou des guillemets', () => {
  const record = buildRecord({ id: 'j1', account: '1', login: 'a;"b"', kind: 'storyboard', status: 'done', events: [] });
  assert.match(toCsv([record]), /"a;""b"""/);
});

test('le store disque archive par compte et refuse les chemins hors racine', async () => {
  const store = createUsageStore({ dir });
  await store.archive(buildRecord({ id: 'j1', account: '7', login: 'x', kind: 'improve', status: 'done', events: [] }));
  assert.equal((await store.forAccount('7')).length, 1);
  assert.equal((await store.forAccount('8')).length, 0);
  await assert.rejects(store.forAccount('../..'), /Identifiant invalide/);
});

test('la rétention supprime les archives de plus de 30 jours', async () => {
  const day = 86_400_000;
  const now = Date.parse('2025-06-01T00:00:00Z');
  const retentionDir = mkdtempSync(join(tmpdir(), 'sparkgen-usage-ret-'));
  after(() => rmSync(retentionDir, { recursive: true, force: true }));
  const store = createUsageStore({ dir: retentionDir, now: () => now });
  const at = (ms) => new Date(ms).toISOString();
  await store.archive({ ...buildRecord({ id: 'old', account: '7', login: 'x', kind: 'improve', status: 'done', events: [] }), endedAt: at(now - 31 * day) });
  await store.archive({ ...buildRecord({ id: 'new', account: '7', login: 'x', kind: 'improve', status: 'done', events: [] }), endedAt: at(now - 2 * day) });
  const kept = await store.forAccount('7');
  assert.deepEqual(kept.map((r) => r.id), ['new']);
});

