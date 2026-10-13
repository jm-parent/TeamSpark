import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

process.env.STUDIO_JOBS_DIR = mkdtempSync(join(tmpdir(), 'studio-jobs-'));
process.env.STUDIO_WORKER = fileURLToPath(new URL('./fake-worker.fixture.mjs', import.meta.url));
const runner = await import('./runner.mjs');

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

test('échec du worker sans rien de récupérable : erreur seule', async () => {
  const job = await run('salvage-2', { ...brief, logoMode: 'none' });
  assert.equal(job.status, 'error');
  assert.equal(job.result, undefined);
});
