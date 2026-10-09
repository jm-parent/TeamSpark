import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildManifest, parseOrigins } from '../src/manifest.js';

test('buildManifest : permissions minimales et origines de Studio', () => {
  const m = buildManifest({ origins: ['https://studio.example.com/app', 'http://localhost:5173'], version: '0.1.0' });
  assert.equal(m.manifest_version, 3);
  assert.equal(m.version, '0.1.0');
  assert.equal(m.minimum_chrome_version, '120');
  assert.deepEqual(m.permissions, ['scripting', 'storage']);
  assert.deepEqual(m.host_permissions, ['https://studio.example.com/*', 'http://localhost:5173/*']);
  assert.deepEqual(m.content_scripts, [{ matches: m.host_permissions, js: ['relay.js'], run_at: 'document_start' }]);
  assert.deepEqual(m.optional_host_permissions, ['http://*/*', 'https://*/*']);
  assert.equal(m.background.service_worker, 'background.js');
  for (const forbidden of ['activeTab', 'tabs', 'cookies', 'webRequest', '<all_urls>']) assert.ok(!m.permissions.includes(forbidden));
});

test('buildManifest : origines dédoublonnées, http(s) obligatoire, au moins une', () => {
  assert.deepEqual(buildManifest({ origins: ['https://a.example.com/x', 'https://a.example.com'], version: '1' }).host_permissions, ['https://a.example.com/*']);
  assert.throws(() => buildManifest({ origins: ['ftp://x'], version: '1' }), /invalide/);
  assert.throws(() => buildManifest({ origins: [], version: '1' }), /origine/);
});

test('buildManifest : http refusé hors boucle locale', () => {
  assert.throws(() => buildManifest({ origins: ['http://studio.example.com'], version: '1' }), /invalide/);
  assert.deepEqual(buildManifest({ origins: ['http://127.0.0.1:3001', 'http://[::1]:5173'], version: '1' }).host_permissions, ['http://127.0.0.1:3001/*', 'http://[::1]:5173/*']);
});

test('parseOrigins : liste séparée par des virgules', () => {
  assert.deepEqual(parseOrigins(' https://a.example.com, ,http://localhost:5173 '), ['https://a.example.com', 'http://localhost:5173']);
  assert.deepEqual(parseOrigins(undefined), []);
});