import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CaptureScheduler, captureDelay, isDuplicate } from '../src/capture.js';
import { fakeClock } from './clock.mjs';

const flat = (v) => new Uint8Array(256).fill(v);

test('captureDelay : navigation, clic et envoi après un délai, repère immédiat, saisie sans capture', () => {
  assert.equal(captureDelay({ type: 'navigate' }), 900);
  assert.equal(captureDelay({ type: 'click' }), 900);
  assert.equal(captureDelay({ type: 'submit' }), 900);
  assert.equal(captureDelay({ type: 'mark' }), 0);
  assert.equal(captureDelay({ type: 'input' }), undefined);
  assert.equal(captureDelay({ type: 'scroll' }), undefined);
});

test('isDuplicate : miniatures proches ou de tailles différentes', () => {
  assert.equal(isDuplicate(flat(10), flat(12)), true);
  assert.equal(isDuplicate(flat(10), flat(200)), false);
  assert.equal(isDuplicate(undefined, flat(10)), false);
  assert.equal(isDuplicate(flat(10), new Uint8Array(100)), false);
});

test('CaptureScheduler : les demandes rapprochées se fondent en une capture, écart minimal respecté', () => {
  const c = fakeClock(0);
  let captures = 0;
  const s = new CaptureScheduler({ capture: () => void captures++, now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer });
  s.request(900);
  c.advance(500);
  s.request(900);
  c.advance(400);
  assert.equal(captures, 0);
  c.advance(500);
  assert.equal(captures, 1);
  s.request(0);
  c.advance(1);
  assert.equal(captures, 1);
  c.advance(598);
  assert.equal(captures, 1);
  c.advance(1);
  assert.equal(captures, 2);
  s.stop();
  s.request(0);
  c.advance(5000);
  assert.equal(captures, 2);
});

test('CaptureScheduler : une capture qui échoue ne casse pas la suivante', async () => {
  const c = fakeClock(0);
  let calls = 0;
  const s = new CaptureScheduler({
    capture: async () => {
      calls++;
      throw new Error('boom');
    },
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
  });
  s.request(0);
  c.advance(1);
  await new Promise((r) => setImmediate(r));
  s.request(0);
  c.advance(700);
  assert.equal(calls, 2);
});