import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { buildJournal } from '../src/journal.mjs';
import { readTrace } from '../src/trace.mjs';
import { parseTour } from '../../server/tour.mjs';

const BASE = 'http://localhost:4555/';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(96)]);

const lines = (...objs) => strToU8(objs.map((o) => JSON.stringify(o)).join('\n'));

function traceZip(extra = {}) {
  return zipSync({
    '0-trace.trace': lines(
      { type: 'before', callId: 'c1', startTime: 1000, class: 'Frame', method: 'goto', params: { url: '/' } },
      { type: 'after', callId: 'c1', endTime: 1200 },
      { type: 'frame-snapshot', snapshot: { callId: 'c1', phase: 'after', isMainFrame: true, frameUrl: BASE } },
      { type: 'before', class: 'Test', method: 'test.step', title: 'Ouvrir les tarifs', startTime: 1400 },
      { type: 'before', callId: 'c2', startTime: 1500, class: 'Frame', method: 'click', params: { selector: 'internal:role=link[name="Tarifs"i]' } },
      { type: 'after', callId: 'c2', endTime: 1600 },
      { type: 'frame-snapshot', snapshot: { callId: 'c2', phase: 'after', isMainFrame: true, frameUrl: `${BASE}tarifs` } },
      { type: 'before', callId: 'c3', startTime: 1700, class: 'Frame', method: 'fill', params: { selector: 'internal:label="Email"i', value: 'jm@exemple.fr' } },
      { type: 'after', callId: 'c3', endTime: 1750 },
    ),
    'screencast/page@1.jpeg': JPEG,
    'screencast/page@2.jpeg': JPEG,
    ...extra,
    '1-trace.trace': lines(
      { type: 'screencast-frame', file: 'screencast/page@1.jpeg', timestamp: 1650 },
      { type: 'screencast-frame', file: 'screencast/page@2.jpeg', timestamp: 1900 },
    ),
  });
}

test('traduit une trace en journal valide, sans valeur saisie', () => {
  const trace = readTrace(traceZip());
  const { journal, files } = buildJournal({ traces: [trace], baseUrl: BASE, startedAt: Date.parse('2026-01-01T10:00:00Z') });

  assert.deepEqual(
    journal.events.map((e) => e.type),
    ['navigate', 'mark', 'click', 'navigate', 'input'],
  );
  assert.equal(journal.events[0].t, 0);
  assert.equal(journal.events[2].target.text, 'Tarifs');
  assert.equal(journal.events.at(-1).masked, true);
  assert.equal(JSON.stringify(journal).includes('jm@exemple.fr'), false);

  const parsed = parseTour(journal, Object.fromEntries(files));
  assert.equal(parsed.target, BASE);
  assert.equal(parsed.shots.length, 1);
});

test('refuse un parcours de plus de 30 minutes', () => {
  const trace = readTrace(
    zipSync({
      '0-trace.trace': lines(
        { type: 'before', callId: 'a', startTime: 0, class: 'Frame', method: 'goto', params: { url: '/' } },
        { type: 'after', callId: 'a', endTime: 10 },
        { type: 'before', callId: 'b', startTime: 31 * 60_000, class: 'Frame', method: 'goto', params: { url: '/x' } },
        { type: 'after', callId: 'b', endTime: 31 * 60_000 + 10 },
      ),
    }),
  );
  assert.throws(() => buildJournal({ traces: [trace], baseUrl: BASE, startedAt: 0 }), /30 minutes/);
});
