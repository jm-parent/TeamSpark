import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { BRAG_SKILLS_DIR, bragPrompt, decideBragPermission, describeBragActivity } from './brag.mjs';

const jobDir = join('data', 'job-1');
const opts = { jobDir, skillsDirs: [BRAG_SKILLS_DIR] };

test('Brag : commandes autorisées, redirections et commandes inconnues refusées', () => {
  const shell = (identifiers, hasWriteFileRedirection = false) => ({
    kind: 'shell',
    commands: identifiers.map((identifier) => ({ identifier })),
    hasWriteFileRedirection,
  });
  assert.equal(decideBragPermission(shell(['npx']), opts).kind, 'approved');
  assert.equal(decideBragPermission(shell(['npx', 'hyperframes']), opts).kind, 'approved');
  assert.equal(decideBragPermission(shell(['curl']), opts).kind, 'reject');
  assert.equal(decideBragPermission(shell(['npx'], true), opts).kind, 'reject');
  assert.equal(decideBragPermission(shell([]), opts).kind, 'reject');
  // Le SDK peut mettre la commande complète, avec ses arguments, dans identifier.
  assert.equal(decideBragPermission(shell([`cat ${join(jobDir, 'storyboard.json')}`]), opts).kind, 'approved');
  assert.equal(decideBragPermission(shell(['echo test']), opts).kind, 'approved');
  assert.equal(decideBragPermission(shell(['/usr/bin/cat x.json']), opts).kind, 'approved');
  assert.equal(decideBragPermission(shell(['curl https://example.com']), opts).kind, 'reject');
});

test('Brag : écriture seulement dans le job', () => {
  assert.equal(decideBragPermission({ kind: 'write', fileName: join(jobDir, 'brag', 'index.html') }, opts).kind, 'approved');
  assert.equal(decideBragPermission({ kind: 'write', fileName: join('data', 'autre', 'x.html') }, opts).kind, 'reject');
  assert.equal(decideBragPermission({ kind: 'write', fileName: join(jobDir, '..', 'x.html') }, opts).kind, 'reject');
});

test('Brag : lecture dans le job et les skills, rien d\'autre', () => {
  assert.equal(decideBragPermission({ kind: 'read', path: join(jobDir, 'storyboard.json') }, opts).kind, 'approved');
  assert.equal(decideBragPermission({ kind: 'read', path: join(BRAG_SKILLS_DIR, 'brag', 'SKILL.md') }, opts).kind, 'approved');
  assert.equal(decideBragPermission({ kind: 'read', path: join('C:', 'Users', 'secret.txt') }, opts).kind, 'reject');
});

test('Brag : url, mcp et autres demandes refusées', () => {
  assert.equal(decideBragPermission({ kind: 'url' }, opts).kind, 'reject');
  assert.equal(decideBragPermission({ kind: 'mcp' }, opts).kind, 'reject');
});

test('Brag : lire une référence step-N est une étape, un autre outil une ligne de journal', () => {
  assert.deepEqual(describeBragActivity({ toolName: 'view', arguments: { path: join(BRAG_SKILLS_DIR, 'brag', 'references', 'step-3-compose.md') } }), { type: 'phase', id: 3 });
  assert.deepEqual(describeBragActivity({ toolName: 'view', arguments: { path: join(jobDir, 'storyboard.json') } }), { type: 'log', text: `Outil view : ${join(jobDir, 'storyboard.json')}` });
  assert.deepEqual(describeBragActivity({ toolName: 'bash', arguments: { command: 'npx hyperframes check' } }), { type: 'log', text: 'Outil bash : npx hyperframes check' });
  assert.equal(describeBragActivity({ toolName: 'bash', arguments: { command: 'x'.repeat(400) } }).text.length, 160);
});

test('Brag : le prompt impose les durées, l\'ordre et le dossier de sortie', () => {
  const scenes = [
    { titre: 'Accroche', duree: 8 },
    { titre: 'Chiffres', duree: 12 },
    { titre: 'Fin', duree: 10 },
  ];
  const prompt = bragPrompt({ jobDir, scenes });
  assert.match(prompt, /Durée totale : 30 s/);
  assert.match(prompt, /1\. Accroche — 8 s\n {2}2\. Chiffres — 12 s\n {2}3\. Fin — 10 s/);
  assert.ok(prompt.includes(join(jobDir, 'brag')));
  assert.match(prompt, /pas de voix/);
  assert.match(prompt, /N'utilise pas brag-slim/);
});
