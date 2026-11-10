import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { decideHyperframesPermission, describeHyperframesActivity, describeToolFailure, hyperframesPrompt } from './hyperframes.mjs';

const jobDir = join('data', 'job-1');
const skillPath = join('skills', 'hyperframes');
const opts = { jobDir, skillsDirs: [skillPath] };

test('HyperFrames : commandes autorisées, redirections et commandes inconnues refusées', () => {
  const shell = (identifiers, hasWriteFileRedirection = false) => ({
    kind: 'shell',
    commands: identifiers.map((identifier) => ({ identifier })),
    hasWriteFileRedirection,
  });
  assert.equal(decideHyperframesPermission(shell(['npx']), opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission(shell(['npx', 'hyperframes']), opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission(shell(['curl']), opts).kind, 'reject');
  assert.equal(decideHyperframesPermission(shell(['npx'], true), opts).kind, 'reject');
  assert.equal(decideHyperframesPermission(shell([]), opts).kind, 'reject');
  // Le SDK peut mettre la commande complète, avec ses arguments, dans identifier.
  assert.equal(decideHyperframesPermission(shell([`cat ${join(jobDir, 'storyboard.json')}`]), opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission(shell(['/usr/bin/cat x.json']), opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission(shell(['curl https://example.com']), opts).kind, 'reject');
});

test('raea : render, guide et check autorisés, init et add refusés (réseau)', () => {
  const raea = (fullCommandText) => ({
    kind: 'shell',
    commands: [{ identifier: 'raea' }],
    fullCommandText,
    hasWriteFileRedirection: false,
  });
  assert.equal(decideHyperframesPermission(raea('raea render piece.tsx -o ../raea.mp4 --quality draft'), opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission(raea('raea guide craft'), opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission(raea('raea check'), opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission(raea('raea init demo'), opts).kind, 'reject');
  assert.equal(decideHyperframesPermission(raea('raea add some-block'), opts).kind, 'reject');
  assert.equal(decideHyperframesPermission(raea('cd raea/composition && raea render piece.tsx && raea add x'), opts).kind, 'reject');
  assert.equal(decideHyperframesPermission(raea(''), opts).kind, 'reject');
});

test('HyperFrames : écriture seulement dans le job', () => {
  assert.equal(decideHyperframesPermission({ kind: 'write', fileName: join(jobDir, 'hyperframes', 'index.html') }, opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission({ kind: 'write', fileName: join('data', 'autre', 'x.html') }, opts).kind, 'reject');
  assert.equal(decideHyperframesPermission({ kind: 'write', fileName: join(jobDir, '..', 'x.html') }, opts).kind, 'reject');
});

test('HyperFrames : lecture dans le job et le skill, rien d\'autre', () => {
  assert.equal(decideHyperframesPermission({ kind: 'read', path: join(jobDir, 'storyboard.json') }, opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission({ kind: 'read', path: join(skillPath, 'SKILL.md') }, opts).kind, 'approve-once');
  assert.equal(decideHyperframesPermission({ kind: 'read', path: join('C:', 'Users', 'secret.txt') }, opts).kind, 'reject');
});

test('HyperFrames : url, mcp et autres demandes refusées', () => {
  assert.equal(decideHyperframesPermission({ kind: 'url' }, opts).kind, 'reject');
  assert.equal(decideHyperframesPermission({ kind: 'mcp' }, opts).kind, 'reject');
});

test('HyperFrames : les commandes init, check et render sont des étapes, le reste une ligne de journal', () => {
  assert.deepEqual(describeHyperframesActivity({ toolName: 'bash', arguments: { command: 'npx hyperframes init scene' } }), { type: 'phase', id: 1 });
  assert.deepEqual(describeHyperframesActivity({ toolName: 'bash', arguments: { command: 'npx hyperframes check' } }), { type: 'phase', id: 2 });
  assert.deepEqual(describeHyperframesActivity({ toolName: 'bash', arguments: { command: 'npx hyperframes render' } }), { type: 'phase', id: 3 });
  assert.deepEqual(describeHyperframesActivity({ toolName: 'view', arguments: { path: join(jobDir, 'storyboard.json') } }), { type: 'log', text: `Outil view : ${join(jobDir, 'storyboard.json')}` });
  assert.deepEqual(describeHyperframesActivity({ toolName: 'bash', arguments: { command: 'ls' } }), { type: 'log', text: 'Outil bash : ls' });
  assert.equal(describeHyperframesActivity({ toolName: 'bash', arguments: { command: 'x'.repeat(400) } }).text.length, 160);
});

test('HyperFrames : un outil en échec laisse une ligne de journal, un succès rien', () => {
  assert.equal(describeToolFailure({ success: true }), null);
  assert.equal(describeToolFailure({ toolCallId: 'a' }), null);
  assert.equal(describeToolFailure({ success: false, error: { code: 'denied', message: 'shell\n  refusé' } }), 'Échec d’un outil (denied) : shell refusé');
  assert.equal(describeToolFailure({ success: false }), 'Échec d’un outil');
  assert.equal(describeToolFailure({ success: false, error: { message: 'x'.repeat(400) } }).length, 160);
});

test('HyperFrames : le prompt impose les durées, l\'ordre et le dossier de sortie', () => {
  const scenes = [
    { titre: 'Accroche', duree: 8 },
    { titre: 'Chiffres', duree: 12 },
    { titre: 'Fin', duree: 10 },
  ];
  const prompt = hyperframesPrompt({ jobDir, scenes, skillPath });
  assert.match(prompt, /Durée totale : 30 s/);
  assert.match(prompt, /1\. Accroche — 8 s\n {2}2\. Chiffres — 12 s\n {2}3\. Fin — 10 s/);
  assert.ok(prompt.includes(join(jobDir, 'hyperframes', 'hyperframes.mp4')));
  assert.ok(prompt.includes(join(skillPath, 'SKILL.md')));
  assert.match(prompt, /Pas de voix/);
});

test('HyperFrames : le thème et son design dirigent le style de la vidéo', () => {
  const theme = { nom: 'Océan', ambiance: 'calme', couleurs: ['#0a2540', '#ffd166'], design: { typographie: 'serif', densite: 'aeree' } };
  const prompt = hyperframesPrompt({ jobDir, scenes: [{ titre: 'A', duree: 5 }], theme, skillPath });
  assert.match(prompt, /thème « Océan », calme, couleurs #0a2540, #ffd166, /);
  assert.match(prompt, /Respecte ces couleurs/);
  assert.doesNotMatch(hyperframesPrompt({ jobDir, scenes: [{ titre: 'A', duree: 5 }], skillPath }), /Respecte ces couleurs/);
});
