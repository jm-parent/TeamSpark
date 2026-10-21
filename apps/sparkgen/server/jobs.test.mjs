import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as jobs from './jobs.mjs';

// Dossier de test dans le projet (pas dans os.tmpdir()), supprimé à la fin.
const here = dirname(fileURLToPath(import.meta.url));
let root;
before(() => (root = mkdtempSync(join(here, '.jobs-test-'))));
after(() => rmSync(root, { recursive: true, force: true }));

test('createJob : identifiant UUID aléatoire et dossier dédié sous dir', () => {
  const job = jobs.createJob({ account: 'compte-creation', dir: root });
  assert.match(job.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(job.dir, join(root, job.id));
  assert.equal(job.status, 'queued');
  assert.deepEqual(readdirSync(job.dir), []);
  jobs.endJob(job.id, 'done');
});

test('un seul job actif par compte : le second est refusé, les autres comptes non touchés', () => {
  const first = jobs.createJob({ account: 'compte-unique', dir: root });
  assert.throws(() => jobs.createJob({ account: 'compte-unique', dir: root }), /déjà en cours pour ce compte/);
  const other = jobs.createJob({ account: 'compte-autre', dir: root });

  jobs.endJob(first.id, 'done');
  jobs.endJob(jobs.createJob({ account: 'compte-unique', dir: root }).id, 'error');
  jobs.endJob(other.id, 'done');
});

test('createJob refuse un compte absent, endJob un statut inconnu', () => {
  assert.throws(() => jobs.createJob({ account: '', dir: root }), /Compte requis/);
  const job = jobs.createJob({ account: 'compte-statut', dir: root });
  assert.throws(() => jobs.endJob(job.id, 'running'), /Fin de job inconnue/);
  jobs.endJob(job.id, 'done');
});

test('cancelJob : libère le compte, ignore la fin du worker, sans effet sur un job terminé', () => {
  const job = jobs.createJob({ account: 'compte-annule', dir: root });
  assert.equal(jobs.activeJobId('compte-annule'), job.id);
  assert.equal(jobs.cancelJob(job.id), true);
  assert.equal(jobs.activeJobId('compte-annule'), undefined);
  jobs.endJob(job.id, 'done');
  assert.equal(jobs.getJob(job.id).status, 'cancelled');
  assert.equal(jobs.cancelJob(job.id), false);

  const next = jobs.createJob({ account: 'compte-annule', dir: root });
  jobs.endJob(next.id, 'done');
  assert.equal(jobs.cancelJob(next.id), false);
  assert.equal(jobs.getJob(next.id).status, 'done');
});

test('readStoryboard : null sans fichier, contenu sinon', () => {
  const job = jobs.createJob({ account: 'compte-lecture', dir: root });
  assert.equal(jobs.readStoryboard(job.id), null);
  writeFileSync(join(job.dir, 'storyboard.json'), JSON.stringify({ version: 2 }));
  assert.deepEqual(jobs.readStoryboard(job.id), { version: 2 });
  jobs.endJob(job.id, 'done');
});

test('reopenJob remet un job terminé en file, sans changer de dossier ; refusé si un job du compte est actif', () => {
  const job = jobs.createJob({ account: 'compte-reouvre', dir: root });
  jobs.endJob(job.id, 'done');
  const other = jobs.createJob({ account: 'compte-reouvre', dir: root });
  assert.throws(() => jobs.reopenJob(job.id), /déjà en cours pour ce compte/);
  jobs.endJob(other.id, 'done');

  const reopened = jobs.reopenJob(job.id);
  assert.equal(reopened.id, job.id);
  assert.equal(reopened.dir, job.dir);
  assert.equal(reopened.status, 'queued');
  assert.equal(jobs.activeJobId('compte-reouvre'), job.id);
  assert.throws(() => jobs.reopenJob(job.id), /déjà en cours pour ce compte/);
  jobs.endJob(job.id, 'done');
});

test('un identifiant malformé est refusé avant tout accès disque', () => {
  for (const id of ['', '../x', '..\\..\\etc', 'ABC', '00000000-0000-1000-8000-000000000000 ', undefined]) {
    assert.throws(() => jobs.readStoryboard(id), /Identifiant de job invalide/);
    assert.throws(() => jobs.endJob(id, 'done'), /Identifiant de job invalide/);
  }
  assert.throws(() => jobs.readStoryboard('00000000-0000-4000-8000-000000000000'), /Job introuvable/);
});
