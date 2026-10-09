import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadProjects, writeManifest } from './manifest.mjs';

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'spot-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

test('projet valide, ordre alphabétique, défauts', () => {
  const root = fixture({
    'b/project.md': '---\ntitle: B\n---\n',
    'a/project.md': '---\ntitle: A\nteam: [X, Y]\nimages: [c.svg]\nyoutube: jNQXAC9IVRw\n---\n',
    'a/c.svg': '<svg/>',
  });
  const list = loadProjects(root);
  assert.deepEqual(list.map((p) => p.title), ['A', 'B']);
  assert.equal(list[0].images[0], '/projects/a/c.svg');
  assert.equal(list[1].duration, 15);
});

test('erreurs regroupées : média absent, URL youtube, titre manquant', () => {
  const root = fixture({
    'a/project.md': '---\ntitle: A\nlogo: nope.png\nyoutube: https://youtu.be/x\n---\n',
    'b/project.md': '---\ndescription: sans titre\n---\n',
  });
  assert.throws(() => loadProjects(root), (e) => /a: .*nope\.png/.test(e.message) && /a: .*youtube/.test(e.message) && /b: title requis/.test(e.message));
});

test('vidéo locale : chemin résolu, extension et fichier validés', () => {
  const ok = fixture({ 'a/project.md': '---\ntitle: A\nvideo: v.mp4\n---\n', 'a/v.mp4': 'x' });
  assert.equal(loadProjects(ok)[0].video, '/projects/a/v.mp4');
  const bad = fixture({ 'a/project.md': '---\ntitle: A\nvideo: v.mov\n---\n', 'a/v.mov': 'x' });
  assert.throws(() => loadProjects(bad), /\.mp4 ou \.webm/);
});

test('link accepte mailto: et refuse les autres schémas', () => {
  assert.equal(loadProjects(fixture({ 'a/project.md': '---\ntitle: A\nlink: "mailto:x@y.eu?subject=Hi"\n---\n' }))[0].link, 'mailto:x@y.eu?subject=Hi');
  assert.throws(() => loadProjects(fixture({ 'a/project.md': '---\ntitle: A\nlink: ftp://x\n---\n' })), /link/);
});

test('statut facultatif : lu, nettoyé, refusé si vide ou trop long', () => {
  assert.equal(loadProjects(fixture({ 'a/project.md': '---\ntitle: A\n---\n' }))[0].status, undefined);
  assert.equal(loadProjects(fixture({ 'a/project.md': '---\ntitle: A\nstatus: "  Recherche de dev "\n---\n' }))[0].status, 'Recherche de dev');
  assert.throws(() => loadProjects(fixture({ 'a/project.md': `---\ntitle: A\nstatus: ${'x'.repeat(41)}\n---\n` })), /status/);
  assert.throws(() => loadProjects(fixture({ 'a/project.md': '---\ntitle: A\nstatus: ""\n---\n' })), /status/);
});

test('la version change quand un média change', () => {
  const root = fixture({ 'a/project.md': '---\ntitle: A\nlogo: l.svg\n---\n', 'a/l.svg': '1' });
  const pub = mkdtempSync(join(tmpdir(), 'pub-'));
  const v1 = writeManifest(root, pub).version;
  writeFileSync(join(root, 'a/l.svg'), '2');
  assert.notEqual(writeManifest(root, pub).version, v1);
});
