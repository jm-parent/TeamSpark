import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildVisit, parseTour } from '../../studio/server/tour.mjs';
import { LIMITS } from '../src/journal.js';
import { RecordingSession } from '../src/session.js';
import { fakeClock } from './clock.mjs';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const flat = (v) => new Uint8Array(256).fill(v);
const frame = (v) => ({ thumb: flat(v), data: JPEG, ext: 'jpg' });
const tick = () => new Promise((r) => setImmediate(r));
const asFiles = (files) => Object.fromEntries(files.map((f) => [f.name, f.data]));

function setup(frames) {
  const c = fakeClock();
  const states = [];
  const queue = [...frames];
  let grabs = 0;
  const session = new RecordingSession({
    target: 'https://app.example.com/',
    grabFrame: async () => (grabs++, queue.shift()),
    notify: (m) => states.push(m),
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
  });
  return { c, session, states, grabs: () => grabs };
}

test('visite complète : événements, captures dédoublonnées, journal accepté par le serveur', async () => {
  const { c, session, states } = setup([frame(10), frame(10), frame(200)]);
  session.onEvent({ type: 'navigate', url: 'https://app.example.com/login', title: 'Connexion' });
  c.advance(900);
  await tick();
  c.advance(3000);
  session.onEvent({ type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true });
  session.onEvent({ type: 'click', target: { role: 'button', text: 'Se connecter' }, url: 'https://app.example.com/login' });
  c.advance(900);
  await tick();
  c.advance(3000);
  session.onEvent({ type: 'navigate', url: 'https://app.example.com/dashboard', title: 'Tableau de bord' });
  c.advance(900);
  await tick();
  session.onEvent({ type: 'mark', note: 'Rapport créé' });

  const { journal, files } = session.stop();
  assert.equal(journal.events.length, 5);
  assert.equal(journal.shots.length, 2);
  assert.equal(journal.shots[1].url, 'https://app.example.com/dashboard');
  const tour = parseTour(journal, asFiles(files));
  assert.equal(tour.shots.length, 2);
  assert.match(buildVisit(journal, asFiles(files)).markdown, /saisie dans « Mot de passe » \(valeur masquée\)/);
  assert.deepEqual(states.at(-1), { type: 'state', recording: true, events: 5, shots: 2 });
});

test('les saisies et les défilements ne déclenchent aucune capture', async () => {
  const { c, session, grabs } = setup([frame(10)]);
  session.onEvent({ type: 'input', field: { label: 'Nom', kind: 'text' }, value: 'Ventes' });
  session.onEvent({ type: 'scroll' });
  c.advance(5000);
  await tick();
  assert.equal(grabs(), 0);
});

test('événements invalides abandonnés, plafond de durée respecté, arrêt définitif', async () => {
  const { c, session } = setup([frame(10)]);
  session.onEvent({ type: 'navigate', url: 'about:blank' });
  session.onEvent({ type: 'hover' });
  assert.equal(session.journal.events.length, 0);
  session.onEvent({ type: 'submit' });
  assert.equal(session.full, false);
  c.advance(LIMITS.durationMs);
  assert.equal(session.full, true);
  session.onEvent({ type: 'submit' });
  assert.equal(session.journal.events.length, 1);
  session.stop();
  session.onEvent({ type: 'submit' });
  assert.equal(session.journal.events.length, 1);
  assert.equal(session.recording, false);
});

test('une capture qui arrive après l\'arrêt est ignorée', async () => {
  const c = fakeClock();
  let release;
  const session = new RecordingSession({
    target: 'https://app.example.com/',
    grabFrame: () => new Promise((r) => (release = r)),
    now: c.now,
    setTimer: c.setTimer,
    clearTimer: c.clearTimer,
  });
  session.onEvent({ type: 'navigate', url: 'https://app.example.com/', title: '' });
  c.advance(900);
  const { journal } = session.stop();
  release(frame(10));
  await tick();
  assert.equal(journal.shots.length, 0);
  assert.equal(session.journal.shots.length, 0);
});
test('plus aucune capture une fois le plafond d’octets atteint', async () => {
  const { c, session, grabs } = setup([{ thumb: flat(10), data: Buffer.alloc(LIMITS.shotBytes), ext: 'jpg' }, frame(200)]);
  session.onEvent({ type: 'navigate', url: 'https://app.example.com/a', title: '' });
  c.advance(900);
  await tick();
  assert.equal(session.journal.shots.length, 1);
  session.onEvent({ type: 'click', target: { role: 'button', text: 'x' } });
  c.advance(2000);
  await tick();
  assert.equal(grabs(), 1);
  assert.equal(session.journal.shots.length, 1);
});
