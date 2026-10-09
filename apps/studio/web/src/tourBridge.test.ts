import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isHttpUrl, parseExtMessage } from './tourBridge.ts';

const ext = (m: Record<string, unknown>) => ({ source: 'teamspark-ext', ...m });

test('parseExtMessage : messages valides de l\'extension', () => {
  assert.deepEqual(parseExtMessage(ext({ type: 'pong', version: '1.2.0' })), { type: 'pong', version: '1.2.0' });
  assert.deepEqual(parseExtMessage(ext({ type: 'state', recording: true, events: 12, shots: 3 })), { type: 'state', recording: true, events: 12, shots: 3 });
  assert.deepEqual(parseExtMessage(ext({ type: 'started' })), { type: 'started' });
  assert.deepEqual(parseExtMessage(ext({ type: 'uploaded' })), { type: 'uploaded' });
  assert.deepEqual(parseExtMessage(ext({ type: 'error', message: 'Refusé' })), { type: 'error', message: 'Refusé' });
});

test('parseExtMessage : tout le reste est ignoré ou borné', () => {
  for (const bad of [null, undefined, 'x', 5, [], {}, { type: 'pong' }, { source: 'teamspark-studio', type: 'pong' }, ext({ type: 'inconnu' }), { source: 'teamspark-ext' }]) {
    assert.equal(parseExtMessage(bad), undefined);
  }
  assert.deepEqual(parseExtMessage(ext({ type: 'pong', version: 'v'.repeat(100) })), { type: 'pong', version: 'v'.repeat(20) });
  assert.deepEqual(parseExtMessage(ext({ type: 'state', recording: 'oui', events: -1, shots: 1.5 })), { type: 'state', recording: false, events: 0, shots: 0 });
  assert.deepEqual(parseExtMessage(ext({ type: 'error', message: 42 })), { type: 'error', message: "L'extension a signalé une erreur." });
});

test('isHttpUrl : seulement http et https', () => {
  assert.ok(isHttpUrl('https://app.example.com/x'));
  assert.ok(isHttpUrl('http://localhost:3000'));
  for (const bad of ['', 'app.example.com', 'ftp://x', 'javascript:alert(1)', 'https://']) assert.equal(isHttpUrl(bad), false);
});