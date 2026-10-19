import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fsStore } from './history.mjs';
import { STATS_TTL_MS, aggregate, createStats, toCsv, toRecord } from './stats.mjs';

const job = (id, over = {}) => ({
  id,
  kind: 'video',
  status: 'done',
  engine: 'copilot',
  brief: { title: 'Secret titre', model: 'claude-haiku-5.5', duration: 40, language: 'fr', logoMode: 'ai', imageUsage: 50, focus: 'x' },
  input: { shots: [{}, {}], repoContext: 'abc' },
  createdAt: 1000,
  startedAt: 2000,
  endedAt: 62_000,
  durationMs: 60_000,
  steps: [
    { id: 'plan', startedAt: 2000, endedAt: 22_000, usage: { calls: 2, inputTokens: 100, outputTokens: 20, aiu: { value: 0.1 } } },
    { id: 'video-render', startedAt: 22_000, endedAt: 62_000, usage: { calls: 1, inputTokens: 300, outputTokens: 80, aiu: { value: 0.3 } } },
  ],
  usage: { calls: 3, inputTokens: 400, outputTokens: 100, totalTokens: 500, aiu: { value: 0.4 }, apiEstimate: { eur: 0.02 } },
  result: { partial: false, videoSeconds: 40, files: [{ kind: 'video', size: 1000 }], warnings: [] },
  ...over,
});

test('toRecord : paramètres, durées et tokens par étape, sans texte saisi', () => {
  const r = toRecord(job('j1'), { zipBytes: 2000 });
  assert.equal(r.totalMs, 60_000);
  assert.equal(r.queueMs, 1000);
  assert.deepEqual(r.steps.map((s) => [s.id, s.ms, s.inputTokens]), [['plan', 20_000, 100], ['video-render', 40_000, 300]]);
  assert.equal(r.screens, 2);
  assert.equal(r.zipBytes, 2000);
  assert.equal(r.videoBytes, 1000);
  assert.ok(!JSON.stringify(r).includes('Secret titre'));
});

test('aggregate : moyennes sur les réussites, taux de réussite sur tout, groupes par paramètre', () => {
  const rs = [
    toRecord(job('a')),
    toRecord(job('b', { durationMs: 120_000, brief: { model: 'claude-haiku-5.5', duration: 80, logoMode: 'none' } })),
    toRecord(job('c', { status: 'error', durationMs: 5000 })),
  ];
  const { overall, dimensions } = aggregate(rs);
  assert.equal(overall.n, 3);
  assert.equal(overall.done, 2);
  assert.ok(Math.abs(overall.successRate - 2 / 3) < 1e-9);
  assert.equal(overall.ms.avg, 90_000);
  assert.equal(overall.ms.median, 60_000);
  assert.equal(overall.steps.find((s) => s.id === 'plan').ms, 20_000);
  assert.deepEqual(dimensions.duration.map((g) => [g.key, g.n]), [['40 s', 2], ['80 s', 1]]);
  assert.equal(dimensions.duration[0].ms.avg, 60_000);
  assert.equal(dimensions.duration[0].tokensPer20s, 250);
  assert.equal(aggregate(rs, { kind: 'analyze' }).overall.n, 0);
});

test('aggregate : coût et tokens rapportés à 20 s, par modèle de coût, et activité par jour', () => {
  const day = Date.UTC(2026, 9, 14, 12);
  const rec = (id, model, duration, eur, at = day) =>
    toRecord(job(id, { endedAt: at, brief: { model, duration }, usage: { totalTokens: 1000, inputTokens: 900, outputTokens: 100, apiEstimate: { eur } } }));
  const { tiers, daily } = aggregate([rec('a', 'claude-haiku-5.5', 40, 0.4), rec('b', 'claude-haiku-5.5', 20, 0.1), rec('c', 'claude-opus-5.5', 40, 4), toRecord(job('d', { status: 'error', endedAt: day + 86_400_000 }))]);
  assert.deepEqual(tiers.map((t) => [t.name, t.n, t.done]), [['Peu coûteux', 3, 2], ['Moyennement coûteux', 0, 0], ['Très coûteux', 1, 1]]);
  assert.ok(Math.abs(tiers[0].eurPer20s - 0.15) < 1e-9); // (0,4 / 2 + 0,1 / 1) / 2
  assert.equal(tiers[0].tokensPer20s, 750);
  assert.equal(tiers[0].inputPer20s, 675);
  assert.equal(tiers[1].eurPer20s, null);
  assert.equal(tiers[2].eurPer20s, 2);
  assert.deepEqual(daily.map((d) => [d.day, d.n, d.done]), [['2026-10-14', 3, 3], ['2026-10-15', 1, 0]]);
});

test('aggregate : rendu et composition ramenés à 20 s de vidéo', () => {
  const { tiers } = aggregate([
    toRecord(job('a', { brief: { model: 'claude-haiku-5.5', duration: 40 } })),
    toRecord(job('b', { brief: { model: 'claude-haiku-5.5', duration: 80 } })),
    toRecord(job('c', { status: 'error' })),
  ]);
  // 40 s de rendu pour 40 s de vidéo, puis pour 80 s : 20 s et 10 s par 20 s de vidéo.
  assert.equal(tiers[0].render20s, 15_000);
  assert.equal(tiers[0].compose20s, null);
  assert.equal(tiers[1].render20s, null);
});

test('aggregate : durée moyenne par étape, par modèle de coût', () => {
  const { tiers } = aggregate([toRecord(job('a')), toRecord(job('b', { status: 'error' })), toRecord(job('c', { brief: { model: 'claude-opus-5.5', duration: 40 } }))]);
  assert.deepEqual(tiers[0].steps.map((s) => [s.id, s.ms]), [['plan', 20_000], ['video-render', 40_000]]);
  assert.deepEqual(tiers[1].steps, []);
  assert.deepEqual(tiers[2].steps.map((s) => [s.id, s.ms]), [['plan', 20_000], ['video-render', 40_000]]);
});

test('toCsv : en-tête avec colonnes par étape, échappement', () => {
  const csv = toCsv([toRecord(job('a', { brief: { model: 'a;b', duration: 40 } }))]);
  const [header, row] = csv.replace('\uFEFF', '').split('\r\n');
  assert.ok(header.startsWith('id;date;kind'));
  assert.ok(header.includes('ms_plan') && header.includes('inputTokens_video-render'));
  assert.ok(row.includes('"a;b"'));
});

test('createStats : enregistre, filtre par période, purge après un an', async () => {
  let t = Date.now();
  const stats = createStats(fsStore(mkdtempSync(join(tmpdir(), 'stats-'))), { now: () => t });
  await stats.record(job('recent', { endedAt: t - 1000 }));
  await stats.record(job('vieux', { endedAt: t - 40 * 24 * 3600_000 }));
  assert.deepEqual((await stats.list({ days: 30 })).map((r) => r.id), ['recent']);
  assert.equal((await stats.list({ days: 90 })).length, 2);

  t += STATS_TTL_MS + 60_000;
  await stats.purge();
  assert.equal((await stats.list({ days: 10_000 })).length, 0);
});
