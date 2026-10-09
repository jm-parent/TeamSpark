import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseExtMessage } from '../../studio/web/src/tourBridge.ts';
import { isHttpUrl, originPattern, pageMessage, parseStudioMessage } from '../src/protocol.js';

const TOKEN = 'a'.repeat(43);
const studio = (m) => ({ source: 'teamspark-studio', ...m });

test('isHttpUrl : seulement http et https', () => {
  assert.ok(isHttpUrl('https://app.example.com/x'));
  assert.ok(isHttpUrl('http://localhost:3000'));
  for (const bad of ['', 'app.example.com', 'ftp://x', 'javascript:alert(1)', 'about:blank', 'chrome-error://chromewebdata/']) assert.equal(isHttpUrl(bad), false);
});

test('parseStudioMessage : ping, cancel et start valides, champs inconnus abandonnés', () => {
  assert.deepEqual(parseStudioMessage(studio({ type: 'ping', extra: 1 })), { type: 'ping' });
  assert.deepEqual(parseStudioMessage(studio({ type: 'cancel' })), { type: 'cancel' });
  assert.deepEqual(
    parseStudioMessage(studio({ type: 'start', id: 'b3b8f1c2-1111-4222-8333-444455556666', token: TOKEN, url: 'https://app.example.com/', extra: 'x' })),
    { type: 'start', id: 'b3b8f1c2-1111-4222-8333-444455556666', token: TOKEN, url: 'https://app.example.com/' },
  );
});

test('parseStudioMessage : tout le reste est refusé', () => {
  const ok = { type: 'start', id: 'abc', token: TOKEN, url: 'https://app.example.com/' };
  for (const bad of [
    null, undefined, 'x', 5, [], {},
    { type: 'ping' },
    { source: 'teamspark-ext', type: 'ping' },
    studio({ type: 'inconnu' }),
    studio({ ...ok, token: 'court' }),
    studio({ ...ok, token: 'a'.repeat(44) }),
    studio({ ...ok, token: undefined }),
    studio({ ...ok, id: 'a b' }),
    studio({ ...ok, id: 'x'.repeat(65) }),
    studio({ ...ok, url: 'ftp://x/y' }),
    studio({ ...ok, url: ' https://app.example.com/' }),
    studio({ ...ok, url: 'https://app.example.com/\n' }),
    studio({ ...ok, url: `https://a.example.com/${'x'.repeat(2000)}` }),
  ]) {
    assert.equal(parseStudioMessage(bad), undefined);
  }
});

test('pageMessage : chaque message est accepté tel quel par parseExtMessage de Studio', () => {
  for (const m of [
    { type: 'pong', version: '0.1.0' },
    { type: 'started' },
    { type: 'state', recording: true, events: 3, shots: 1 },
    { type: 'uploaded' },
    { type: 'error', message: 'Refusé' },
  ]) {
    assert.deepEqual(parseExtMessage(pageMessage(m)), m);
  }
  assert.equal(pageMessage({ type: 'start' }), undefined);
  assert.equal(pageMessage(undefined), undefined);
  assert.deepEqual(parseExtMessage(pageMessage({ type: 'state', recording: 'oui', events: -5, shots: 1.5 })), { type: 'state', recording: false, events: 0, shots: 0 });
  assert.equal(pageMessage({ type: 'error', message: 'x'.repeat(900) }).message.length, 300);
});

test('originPattern : une origine, sans chemin ni paramètres', () => {
  assert.equal(originPattern('https://app.example.com/dashboard?x=1#y'), 'https://app.example.com/*');
  assert.equal(originPattern('http://localhost:3000/a'), 'http://localhost:3000/*');
  assert.throws(() => originPattern('pas une url'));
});