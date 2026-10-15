import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { FeedbackError, MAX_TEXT, cleanFeedback, createFeedback } from './feedback.mjs';
import { fsStore } from './history.mjs';

const setup = () => {
  let t = 1_700_000_000_000;
  return { feedback: createFeedback(fsStore(mkdtempSync(join(tmpdir(), 'fb-'))), { now: () => t }), advance: (ms) => (t += ms) };
};

test('texte obligatoire, type inconnu = autre, contexte nettoyé', () => {
  assert.throws(() => cleanFeedback({ text: '   ' }), FeedbackError);
  const c = cleanFeedback({ type: 'nimporte', text: 'x'.repeat(MAX_TEXT + 50), context: { jobId: '../etc', page: '#/job/abc', extra: 'ignoré' } });
  assert.equal(c.type, 'autre');
  assert.equal(c.text.length, MAX_TEXT);
  assert.equal(c.context.jobId, '');
  assert.equal(c.context.page, '#/job/abc');
  assert.ok(!('extra' in c.context));
});

test('enregistre, liste du plus récent au plus ancien, supprime', async () => {
  const { feedback, advance } = setup();
  const a = await feedback.add(1, 'alice', { type: 'bug', text: 'premier' });
  advance(1000);
  const b = await feedback.add(2, 'bob', { type: 'idee', text: 'second', context: { jobId: 'job-1' } });
  const list = await feedback.list();
  assert.deepEqual(list.map((i) => [i.id, i.login, i.type]), [[b, 'bob', 'idee'], [a, 'alice', 'bug']]);
  assert.equal(list[0].context.jobId, 'job-1');
  await feedback.remove(a);
  assert.deepEqual((await feedback.list()).map((i) => i.id), [b]);
});

test('au plus 5 signalements par compte en 10 minutes', async () => {
  const { feedback, advance } = setup();
  for (let i = 0; i < 5; i++) await feedback.add(1, 'alice', { text: `m${i}` });
  await assert.rejects(() => feedback.add(1, 'alice', { text: 'trop' }), (e) => e.status === 429);
  await feedback.add(2, 'bob', { text: 'autre compte' });
  advance(11 * 60_000);
  await feedback.add(1, 'alice', { text: 'de nouveau' });
});
