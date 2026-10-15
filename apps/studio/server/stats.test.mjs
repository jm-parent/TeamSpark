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
  brief: { title: 'Secret titre', model: 'gpt-6-luna', duration: 40, language: 'fr', logoMode: 'ai', imageUsage: 50, focus: 'x' },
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
    toRecord(job('b', { durationMs: 120_000, brief: { model: 'gpt-6-luna', duration: 80, logoMode: 'none' } })),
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
