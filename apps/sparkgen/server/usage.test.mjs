import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildRecord, createUsageStore, summarizeUsage, toCsv } from './usage.mjs';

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

