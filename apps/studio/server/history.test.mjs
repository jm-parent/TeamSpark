import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { zipSync } from 'fflate';
import { HISTORY_TTL_MS, createHistory, fsStore } from './history.mjs';

const setup = () => {
  const jobs = mkdtempSync(join(tmpdir(), 'hist-jobs-'));
  const store = fsStore(mkdtempSync(join(tmpdir(), 'hist-store-')));
  let t = Date.now();
  const history = createHistory(store, { jobDir: (id) => join(jobs, id), now: () => t });
  return { jobs, store, history, advance: (ms) => (t += ms) };
};

// Reproduit ce que le runner laisse sur le disque pour une génération réussie.
const finishedJob = (jobs, id, owner = 42) => {
  const dir = join(jobs, id);
  const video = join(dir, '_spotlight', 'mon-outil', 'brag.mp4');
  mkdirSync(join(dir, '_spotlight', 'mon-outil'), { recursive: true });
  mkdirSync(join(dir, 'docs', 'screenshots'), { recursive: true });
  mkdirSync(join(dir, 'brag-output', 'x'), { recursive: true });
  writeFileSync(video, 'VIDEO');
  writeFileSync(join(dir, 'docs', 'screenshots', '01.png'), 'PNG');
  writeFileSync(join(dir, 'brag-output', 'x', 'share-copy.txt'), 'texte');
  writeFileSync(join(dir, 'result.zip'), zipSync({ 'mon-outil/brag.mp4': new TextEncoder().encode('VIDEO'), 'extras/share-copy.txt': new TextEncoder().encode('texte') }));
  return {
    id,
    owner,
    token: 'secret-token',
    kind: 'video',
    engine: 'copilot',
    status: 'done',
    brief: { title: 'Mon outil', duration: 40 },
    input: { shots: [{ file: '01.png', caption: '' }], repoContext: '' },
    steps: [{ id: 'plan', label: 'Plan', state: 'done', log: ['a'], usage: { calls: 1, inputTokens: 10, outputTokens: 5 } }],
    log: ['a'],
    usage: { calls: 1, inputTokens: 10, outputTokens: 5, apiEstimate: { eur: 0.5 } },
    durationMs: 90_000,
    createdAt: 1,
    result: {
      slug: 'mon-outil',
      partial: false,
      files: [{ name: 'brag.mp4', size: 5, kind: 'video' }],
      extras: [{ name: 'share-copy.txt', size: 5 }],
      warnings: [],
      videoSeconds: 40,
      served: { 'brag.mp4': video, 'extras/share-copy.txt': join(dir, 'brag-output', 'x', 'share-copy.txt') },
    },
  };
};

test('sauvegarde puis restauration : zip, fichiers servis et entrées reviennent, sans jeton', async () => {
  const { jobs, store, history } = setup();
  await history.save(finishedJob(jobs, 'job-1'));

  const meta = (await store.get('sessions/42/job-1/meta.json')).toString();
  assert.ok(!meta.includes('secret-token'));

  const dir2 = mkdtempSync(join(tmpdir(), 'hist-jobs-'));
  const h2 = createHistory(store, { jobDir: (id) => join(dir2, id) });
  const job = await h2.restore('job-1', 42);
  assert.equal(job.status, 'done');
  assert.equal(job.restored, true);
  assert.equal(job.durationMs, 90_000);
  assert.equal(job.steps[0].usage.inputTokens, 10);
  assert.equal(readFileSync(job.result.served['brag.mp4'], 'utf8'), 'VIDEO');
  assert.equal(readFileSync(job.result.served['extras/share-copy.txt'], 'utf8'), 'texte');
  assert.ok(existsSync(join(dir2, 'job-1', 'result.zip')));
  assert.equal(readFileSync(join(dir2, 'job-1', 'docs', 'screenshots', '01.png'), 'utf8'), 'PNG');
});

test('liste : triée, isolée par propriétaire, et expirée après 7 jours', async () => {
  const { jobs, history, advance } = setup();
  await history.save(finishedJob(jobs, 'old'));
  advance(1000);
  await history.save(finishedJob(jobs, 'new'));
  await history.save(finishedJob(jobs, 'other', 7));

  const mine = await history.list(42);
  assert.deepEqual(mine.map((s) => s.id), ['new', 'old']);
  assert.equal(mine[0].durationMs, 90_000);
  assert.equal(mine[0].costEur, 0.5);
  assert.deepEqual((await history.list(7)).map((s) => s.id), ['other']);
  assert.equal(await history.restore('other', 42), undefined);

  advance(HISTORY_TTL_MS - 500);
  assert.deepEqual((await history.list(42)).map((s) => s.id), ['new']);
  advance(1000);
  assert.deepEqual(await history.list(42), []);
  assert.equal(await history.restore('new', 42), undefined);
});

test('suppression et purge', async () => {
  const { jobs, store, history, advance } = setup();
  await history.save(finishedJob(jobs, 'a'));
  await history.save(finishedJob(jobs, 'b'));
  await history.remove('a', 42);
  assert.deepEqual((await history.list(42)).map((s) => s.id), ['b']);

  advance(HISTORY_TTL_MS + 60_000);
  await history.purge();
  assert.deepEqual(await store.list('sessions/'), []);
});

test('renommage : titre changé, expiration inchangée, autre compte et session absente refusés', async () => {
  const { jobs, history, advance } = setup();
  await history.save(finishedJob(jobs, 'r1'));
  advance(1000);
  assert.equal(await history.rename('r1', 42, 'Nouveau nom'), true);
  assert.equal((await history.list(42))[0].title, 'Nouveau nom');
  assert.equal(await history.rename('r1', 7, 'Intrus'), false);
  assert.equal(await history.rename('absente', 42, 'x'), false);

  advance(HISTORY_TTL_MS - 1500);
  assert.equal((await history.list(42)).length, 1);
  advance(1000);
  assert.deepEqual(await history.list(42), []);
});

test('identifiants invalides refusés (pas de traversée de chemin)', async () => {
  const { history } = setup();
  await assert.rejects(history.restore('../x', 42));
  await assert.rejects(history.remove('a/../b', 42));
  await assert.rejects(history.list('..'));
});
