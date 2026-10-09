import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { buildExtensionZip } from './extension.mjs';

const fixture = () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-ext-'));
  mkdirSync(join(dir, 'dist'));
  writeFileSync(join(dir, 'package.json'), '{"version":"1.2.3"}');
  writeFileSync(join(dir, 'dist', 'background.js'), '// bg');
  writeFileSync(join(dir, 'dist', 'manifest.json'), '{"host_permissions":["http://localhost:5173/*"]}');
  return dir;
};

test('le zip réécrit le manifeste pour l’origine de Studio', () => {
  const files = unzipSync(buildExtensionZip('https://studio.exemple.com', { dir: fixture() }));
  assert.deepEqual(Object.keys(files).sort(), ['teamspark-extension/background.js', 'teamspark-extension/manifest.json']);
  const manifest = JSON.parse(strFromU8(files['teamspark-extension/manifest.json']));
  assert.equal(manifest.version, '1.2.3');
  assert.deepEqual(manifest.host_permissions, ['https://studio.exemple.com/*']);
});

test('refuse sans build ou avec une origine http non locale', () => {
  assert.throws(() => buildExtensionZip('https://studio.exemple.com', { dir: mkdtempSync(join(tmpdir(), 'studio-ext-')) }), /construite/);
  assert.throws(() => buildExtensionZip('http://studio.exemple.com', { dir: fixture() }), /http/);
});
