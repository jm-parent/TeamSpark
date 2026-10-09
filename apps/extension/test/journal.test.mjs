import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildVisit, parseTour } from '../../studio/server/tour.mjs';
import { LIMITS, addEvent, addShot, createJournal, finalize, normalizeEvent, shotsFull } from '../src/journal.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
const T0 = 1_000_000;
const asFiles = (files) => Object.fromEntries(files.map((f) => [f.name, f.data]));

test('normalizeEvent : types connus, champs bornés, URL http(s) obligatoire', () => {
  assert.deepEqual(normalizeEvent({ type: 'navigate', url: 'https://a.example.com/x', title: 'T'.repeat(300), extra: 1 }), { type: 'navigate', url: 'https://a.example.com/x', title: 'T'.repeat(200) });
  assert.equal(normalizeEvent({ type: 'navigate', url: 'about:blank' }), undefined);
  assert.equal(normalizeEvent({ type: 'navigate', url: ['https://a.example.com/'] }), undefined);
  assert.deepEqual(normalizeEvent({ type: 'click', target: { role: 'button', text: 'OK' }, url: 'chrome-error://x' }), { type: 'click', target: { role: 'button', text: 'OK' } });
  assert.deepEqual(normalizeEvent({ type: 'click', target: { role: 'button', text: 'OK' }, url: ['https://a.example.com/'] }), { type: 'click', target: { role: 'button', text: 'OK' } });
  assert.deepEqual(normalizeEvent({ type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true, value: 'secret' }), { type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true });
  assert.deepEqual(normalizeEvent({ type: 'input', field: { label: 'Nom', kind: 'text' }, value: 'v'.repeat(900) }).value.length, 500);
  assert.deepEqual(normalizeEvent({ type: 'mark', note: 'Rapport créé' }), { type: 'mark', note: 'Rapport créé' });
  assert.deepEqual(normalizeEvent({ type: 'submit' }), { type: 'submit' });
  for (const bad of [null, undefined, 'x', {}, { type: 'hover' }]) assert.equal(normalizeEvent(bad), undefined);
});

test('normalizeEvent : masque les mots de passe et seul true masque explicitement', () => {
  assert.deepEqual(normalizeEvent({ type: 'input', field: { label: 'Mot de passe', kind: 'password' }, value: 'secret' }), { type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true });
  assert.deepEqual(normalizeEvent({ type: 'input', field: { label: 'Nom', kind: 'text' }, masked: 'true', value: 'visible' }), { type: 'input', field: { label: 'Nom', kind: 'text' }, value: 'visible' });
});

test('addEvent : horodatages jamais décroissants, plafonds respectés', () => {
  const j = createJournal('https://a.example.com/', T0);
  assert.equal(addEvent(j, { type: 'submit' }, T0 + 5000).t, 5000);
  assert.equal(addEvent(j, { type: 'submit' }, T0 + 4000).t, 5000);
  const full = createJournal('https://a.example.com/', T0);
  for (let i = 0; i < LIMITS.events; i++) assert.ok(addEvent(full, { type: 'scroll' }, T0 + i));
  assert.equal(addEvent(full, { type: 'scroll' }, T0 + LIMITS.events), undefined);
  const late = createJournal('https://a.example.com/', T0);
  assert.equal(addEvent(late, { type: 'scroll' }, T0 + LIMITS.durationMs), undefined);
});

test('addEvent : ignore les événements rejetés et conserve un journal valide', () => {
  const j = createJournal('https://a.example.com/', T0);
  assert.equal(addEvent(j, normalizeEvent({ type: 'navigate', url: 'about:blank' }), T0), undefined);
  assert.deepEqual(j.events, []);
  assert.ok(addEvent(j, normalizeEvent({ type: 'submit' }), T0 + 1000));
  const { journal, files } = finalize(j, T0 + 2000);
  assert.doesNotThrow(() => parseTour(journal, asFiles(files)));
});

test('addEvent : tronque les horodatages fractionnaires en entier', () => {
  const j = createJournal('https://a.example.com/', T0);
  assert.equal(addEvent(j, { type: 'submit' }, T0 + 1500.7).t, 1500);
  const { journal } = finalize(j, T0 + 3000);
  assert.doesNotThrow(() => parseTour(journal, {}));
});

test('addShot : identifiants séquentiels, rattachés au dernier événement, 60 au plus', () => {
  const j = createJournal('https://a.example.com/', T0);
  addEvent(j, { type: 'navigate', url: 'https://a.example.com/', title: '' }, T0);
  assert.equal(addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: JPEG }, T0 + 900), 's01');
  assert.equal(j.events[0].shot, 's01');
  assert.equal(addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: JPEG }, T0 + 1500), 's02');
  assert.equal(j.events[0].shot, 's01');
  for (let i = 2; i < LIMITS.shots; i++) addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: JPEG }, T0 + 2000);
  assert.equal(addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: JPEG }, T0 + 2000), undefined);
});

test('addShot : refuse les URL qui ne sont pas HTTP(S)', () => {
  for (const url of ['about:blank', 'chrome-error://chromewebdata/', undefined]) {
    const j = createJournal('https://a.example.com/', T0);
    assert.equal(addShot(j, { url, ext: 'jpg', data: JPEG }, T0 + 900), undefined);
    assert.deepEqual(j.shots, []);
  }
});

test('addShot : cumul des octets plafonné', () => {
  const j = createJournal('https://a.example.com/', T0);
  const big = Buffer.alloc(LIMITS.shotBytes - 10);
  assert.equal(addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: big }, T0 + 900), 's01');
  assert.equal(addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: Buffer.alloc(11) }, T0 + 1500), undefined);
  assert.equal(addShot(j, { url: 'https://a.example.com/', ext: 'jpg', data: Buffer.alloc(10) }, T0 + 1500), 's02');
  assert.equal(shotsFull(j), true);
});

test('URL réduites à origine + chemin : événements, cible et captures', () => {
  const j = createJournal('https://a.example.com/start?token=1#x', T0);
  assert.equal(j.target, 'https://a.example.com/start');
  assert.equal(normalizeEvent({ type: 'navigate', url: 'https://a.example.com/p?code=s3cr3t#frag', title: '' }).url, 'https://a.example.com/p');
  assert.equal(normalizeEvent({ type: 'click', target: { role: 'link', text: 'x' }, url: 'https://a.example.com/p?code=s3cr3t' }).url, 'https://a.example.com/p');
  addShot(j, { url: 'https://a.example.com/p?code=s3cr3t#frag', ext: 'jpg', data: JPEG }, T0 + 900);
  assert.equal(j.shots[0].url, 'https://a.example.com/p');
});

test('finalize : le journal est accepté par la validation du serveur', () => {
  const j = createJournal('https://app.example.com/', T0);
  addEvent(j, normalizeEvent({ type: 'navigate', url: 'https://app.example.com/login', title: 'Connexion' }), T0);
  addEvent(j, normalizeEvent({ type: 'input', field: { label: 'Mot de passe', kind: 'password' }, masked: true }), T0 + 4000);
  addEvent(j, normalizeEvent({ type: 'click', target: { role: 'button', text: 'Se connecter' }, url: 'https://app.example.com/login' }), T0 + 6000);
  addShot(j, { url: 'https://app.example.com/dashboard', ext: 'jpg', data: JPEG }, T0 + 8000);
  const { journal, files } = finalize(j, T0 + 20_000);
  assert.equal(journal.version, 1);
  assert.deepEqual(files.map((f) => f.name), ['s01.jpg']);
  assert.equal(Object.hasOwn(journal.shots[0], 'data'), false);
  const tour = parseTour(journal, asFiles(files));
  assert.equal(tour.events.length, 3);
  assert.equal(tour.shots.length, 1);
  assert.equal(tour.events[2].shot, 's01');
  assert.match(buildVisit(journal, asFiles(files)).markdown, /saisie dans « Mot de passe » \(valeur masquée\)/);
});

test('finalize : la fin est bornée à 30 minutes', () => {
  const j = createJournal('https://a.example.com/', T0);
  addEvent(j, { type: 'submit' }, T0 + 1000);
  const { journal } = finalize(j, T0 + 2 * LIMITS.durationMs);
  assert.equal(Date.parse(journal.endedAt) - Date.parse(journal.startedAt), LIMITS.durationMs);
  assert.doesNotThrow(() => parseTour(journal, {}));
});

test('finalize : garde une date de fin au moins égale au début si l’horloge recule', () => {
  const j = createJournal('https://a.example.com/', T0);
  addEvent(j, { type: 'submit' }, T0);
  const { journal } = finalize(j, T0 - 5000);
  assert.ok(Date.parse(journal.endedAt) >= Date.parse(journal.startedAt));
  assert.doesNotThrow(() => parseTour(journal, {}));
});