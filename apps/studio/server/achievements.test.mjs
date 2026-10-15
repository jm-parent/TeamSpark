import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CLIENT_IDS, FLOWS, createAchievements, idsForJob } from './achievements.mjs';
import { fsStore } from './history.mjs';
import { TOP_TIER } from './pricing.mjs';

const job = (p = {}) => ({ kind: 'video', status: 'done', flow: 'tech', brief: { model: 'gpt-6-luna', logoMode: 'ai' }, input: { shots: [{ file: '01.png' }] }, ...p });

test('une vidéo réussie débloque le chapeau de son parcours', () => {
  for (const flow of FLOWS) assert.deepEqual(idsForJob(job({ flow })), ['first-video', `hat-${flow}`]);
  assert.deepEqual(idsForJob(job({ flow: 'inconnu' })), ['first-video']);
});

test('chapeau dollar seulement avec le palier le plus coûteux', () => {
  assert.ok(idsForJob(job({ brief: { model: TOP_TIER, logoMode: 'ai' } })).includes('hat-dollar'));
  assert.ok(!idsForJob(job()).includes('hat-dollar'));
});

test('cache-œil : ni capture ni logo importé', () => {
  const none = (brief, input) => idsForJob(job({ brief: { model: 'x', ...brief }, input })).includes('glasses-pirate');
  assert.ok(none({ logoMode: 'ai' }, { shots: [] }));
  assert.ok(none({ logoMode: 'none' }, undefined));
  assert.ok(!none({ logoMode: 'upload' }, { shots: [], logo: 'logo.png' }));
  assert.ok(!none({ logoMode: 'ai' }, { shots: [{ file: '01.png' }] }));
});

test('échec, analyse et génération en cours ne débloquent rien', () => {
  assert.deepEqual(idsForJob(job({ status: 'error' })), []);
  assert.deepEqual(idsForJob(job({ status: 'running' })), []);
  assert.deepEqual(idsForJob(job({ kind: 'analyze' })), []);
});

test('le déblocage est idempotent, cumulatif et propre à chaque compte', async () => {
  const a = createAchievements(fsStore(mkdtempSync(join(tmpdir(), 'ach-'))), { now: () => 7 });
  assert.deepEqual(await a.unlock(1, ['hat-tech', 'hat-tech']), ['hat-tech']);
  assert.deepEqual(await a.unlock(1, ['hat-tech', 'improve']), ['improve']);
  assert.deepEqual(await a.get(1), { 'hat-tech': 7, improve: 7 });
  assert.deepEqual(await a.get(2), {});
});

test('les déblocages simultanés d’un même compte ne s’écrasent pas', async () => {
  const a = createAchievements(fsStore(mkdtempSync(join(tmpdir(), 'ach-'))));
  await Promise.all(['improve', 'example', 'feed', 'advice'].map((id) => a.unlock(1, [id])));
  assert.deepEqual(Object.keys(await a.get(1)).sort(), ['advice', 'example', 'feed', 'improve']);
});

test('la liste blanche du navigateur ne contient aucun succès de génération', () => {
  assert.ok(CLIENT_IDS.every((id) => !id.startsWith('hat-') && id !== 'first-video' && id !== 'glasses-pirate'));
});
