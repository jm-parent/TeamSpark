import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createTourStore } from '../../studio/server/tours.mjs';
import { bridge } from '../../studio/web/src/tourBridge.ts';
import { parseStudioMessage } from '../src/protocol.js';

test('les messages de bridge (Studio) sont acceptés par parseStudioMessage (extension)', () => {
  const posted = [];
  globalThis.location = { origin: 'https://studio.example.com' };
  globalThis.window = { postMessage: (data, origin) => posted.push({ data, origin }) };
  try {
    const store = createTourStore({ root: mkdtempSync(join(tmpdir(), 'bridge-')) });
    const { id, token, target } = store.create('owner', 'https://app.example.com/start?x=1');
    bridge.ping();
    bridge.start({ id, token, url: target });
    bridge.cancel();
    assert.equal(posted.length, 3);
    assert.ok(posted.every((p) => p.origin === 'https://studio.example.com'));
    assert.deepEqual(posted.map((p) => parseStudioMessage(p.data)), [{ type: 'ping' }, { type: 'start', id, token, url: target }, { type: 'cancel' }]);
  } finally {
    delete globalThis.window;
    delete globalThis.location;
  }
});
