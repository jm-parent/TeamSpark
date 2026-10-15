import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

process.env.STUDIO_JOBS_DIR = mkdtempSync(join(tmpdir(), 'studio-jobs-'));
process.env.STUDIO_WORKER = fileURLToPath(new URL('./fake-worker.fixture.mjs', import.meta.url));
const runner = await import('./runner.mjs');
const archived = [];
runner.setArchiver((job) => archived.push({ ...job }));

const run = async (id, brief) => {
  runner.newJobDir(id);
  const job = runner.createJob({ id, owner: 'u', token: 'secret', brief });
  for (let i = 0; i < 100 && job.status !== 'error' && job.status !== 'done'; i++) await new Promise((r) => setTimeout(r, 50));
  return job;
};

const brief = { title: 'Mon Outil', description: 'Un outil.', team: [], link: '', duration: 20, logoMode: 'ai' };

test('échec du worker : l\'erreur est gardée et ce qui a été produit reste affiché', async () => {
  const job = await run('salvage-1', brief);
  assert.equal(job.status, 'error');
  assert.match(job.error, /incomplète/);
  assert.equal(job.result.partial, true);
  assert.ok(job.result.files.some((f) => f.kind === 'logo'));
  assert.ok(job.result.warnings.some((w) => /interrompue/.test(w)));
  assert.equal(job.steps.find((s) => s.state === 'error')?.id, 'logo');
});

test('fin de job : durée, coût par étape et archivage', async () => {
  const job = await run('stats-1', brief);
  assert.ok(job.durationMs >= 0 && job.endedAt >= job.startedAt);
  const logo = job.steps.find((s) => s.id === 'logo');
  assert.equal(logo.usage.inputTokens, 100);
  assert.ok(logo.endedAt);
  assert.equal(job.usageEvents, undefined);
  const copy = archived.find((j) => j.id === 'stats-1');
  assert.equal(copy?.status, 'error');
  assert.equal('token' in copy, false);
});

test('échec du worker sans rien de récupérable : erreur seule', async () => {
  const job = await run('salvage-2', { ...brief, logoMode: 'none' });
  assert.equal(job.status, 'error');
  assert.equal(job.result, undefined);
});
