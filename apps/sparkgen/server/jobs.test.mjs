import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as jobs from './jobs.mjs';

// Dossier de test dans le projet (pas dans os.tmpdir()), supprimé à la fin.
const here = dirname(fileURLToPath(import.meta.url));
let root;
before(() => (root = mkdtempSync(join(here, '.jobs-test-'))));
after(() => rmSync(root, { recursive: true, force: true }));

const draft = () => ({
  version: 1,
  status: 'draft',
  options: { ton: '', langue: 'fr', logo: 'ai', imageUsage: 50 },
  scenes: [{ id: 's1', titre: 'Intro', duree: 10, message: 'Présenter', texte_ecran: 'Constat', visuel: { type: 'aucun' } }],
});

const storyboardJob = (account) => jobs.createJob({ account, kind: 'storyboard', dir: root });

test('createJob : identifiant UUID aléatoire et dossier dédié sous dir', () => {
  const job = storyboardJob('compte-creation');
  assert.match(job.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(job.dir, join(root, job.id));
  assert.equal(job.kind, 'storyboard');
  assert.equal(job.status, 'queued');
  assert.deepEqual(readdirSync(job.dir), []);
  jobs.endJob(job.id, 'done');
});

test('un seul job actif par compte : le second est refusé, les autres comptes non touchés', () => {
  const first = storyboardJob('compte-unique');
  assert.throws(() => storyboardJob('compte-unique'), /déjà en cours pour ce compte/);
  const other = storyboardJob('compte-autre');

  jobs.endJob(first.id, 'done');
  const second = storyboardJob('compte-unique');
  jobs.endJob(second.id, 'error');
  jobs.endJob(other.id, 'done');
});

test('createJob refuse un type inconnu et un compte absent', () => {
  assert.throws(() => jobs.createJob({ account: 'compte-kind', kind: 'video', dir: root }), /Type de job inconnu/);
  assert.throws(() => jobs.createJob({ account: '', kind: 'storyboard', dir: root }), /Compte requis/);
});

test('écriture refusée après validation, fichier inchangé', () => {
  const job = storyboardJob('compte-figé');
  jobs.writeDraft(job.id, draft());
  const validated = jobs.validateJob(job.id, { ton: 'Sobre', langue: 'fr', logo: 'none', imageUsage: 20 });
  assert.equal(validated.status, 'validated');

  const before = readFileSync(join(job.dir, 'storyboard.json'), 'utf8');
  assert.throws(() => jobs.writeDraft(job.id, draft()), /validé : modification refusée/);
  assert.equal(readFileSync(join(job.dir, 'storyboard.json'), 'utf8'), before);
  jobs.endJob(job.id, 'done');
});

test('writeDraft refuse un storyboard hors bornes et un statut validated', () => {
  const job = storyboardJob('compte-brouillon');
  const trop_court = draft();
  trop_court.scenes[0].duree = 4;
  assert.throws(() => jobs.writeDraft(job.id, trop_court), /entre 5 et 60/);
  assert.throws(() => jobs.writeDraft(job.id, { ...draft(), status: 'validated' }), /statut « draft »/);
  assert.equal(jobs.readStoryboard(job.id), null);
  jobs.endJob(job.id, 'done');
});

test('validateJob refuse un storyboard invalide et des options invalides', () => {
  const job = storyboardJob('compte-invalide');
  // Le worker écrit storyboard.json directement : on simule une sortie IA invalide.
  const broken = draft();
  broken.scenes.push({ ...broken.scenes[0], id: 's2', duree: 61 });
  writeFileSync(join(job.dir, 'storyboard.json'), JSON.stringify(broken));
  const before = readFileSync(join(job.dir, 'storyboard.json'), 'utf8');

  assert.throws(() => jobs.validateJob(job.id, {}), /entre 5 et 60/);
  assert.throws(() => jobs.validateJob(job.id, { imageUsage: 150 }), /imageUsage/);
  assert.equal(readFileSync(join(job.dir, 'storyboard.json'), 'utf8'), before);
  jobs.endJob(job.id, 'error');
});

test('validateJob fusionne les options et refuse une seconde validation', () => {
  const job = storyboardJob('compte-options');
  jobs.writeDraft(job.id, draft());
  const validated = jobs.validateJob(job.id, { ton: 'Chaleureux', imageUsage: 80, inconnu: 'ignoré' });
  assert.deepEqual(validated.options, { ton: 'Chaleureux', langue: 'fr', logo: 'ai', imageUsage: 80 });
  assert.deepEqual(jobs.readStoryboard(job.id), validated);
  assert.throws(() => jobs.validateJob(job.id, {}), /déjà validé/);
  jobs.endJob(job.id, 'done');
});

test('un identifiant malformé est refusé avant tout accès disque', () => {
  const malformed = ['', '../x', '..\\..\\etc', 'ABC', '00000000-0000-1000-8000-000000000000 ', undefined];
  for (const id of malformed) {
    assert.throws(() => jobs.readStoryboard(id), /Identifiant de job invalide/);
    assert.throws(() => jobs.writeDraft(id, draft()), /Identifiant de job invalide/);
    assert.throws(() => jobs.validateJob(id, {}), /Identifiant de job invalide/);
    assert.throws(() => jobs.endJob(id, 'done'), /Identifiant de job invalide/);
  }
  assert.throws(() => jobs.readStoryboard('00000000-0000-4000-8000-000000000000'), /Job introuvable/);
});

test('écriture atomique : aucun fichier .tmp résiduel', () => {
  const job = storyboardJob('compte-atomique');
  jobs.writeDraft(job.id, draft());
  const edited = draft();
  edited.scenes[0].titre = 'Modifié';
  jobs.writeDraft(job.id, edited);
  jobs.validateJob(job.id, {});

  assert.deepEqual(readdirSync(job.dir), ['storyboard.json']);
  assert.equal(jobs.readStoryboard(job.id).scenes[0].titre, 'Modifié');
  jobs.endJob(job.id, 'done');
});
