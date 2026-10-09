import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeTour } from './tour-fixture.mjs';
import { TOUR_LIMITS, TourError, maskText, maskTour, parseTour } from './tour.mjs';

const rejects = (mutate, pattern) => {
  const { journal, files } = fakeTour();
  mutate(journal, files);
  assert.throws(() => parseTour(journal, files), (e) => e instanceof TourError && pattern.test(e.message));
};

test('journal nominal accepté', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);
  assert.equal(tour.target, 'https://app.example.com/');
  assert.equal(tour.events.length, 9);
  assert.deepEqual(tour.shots.map((s) => [s.id, s.ext]), [['s04', 'png'], ['s09', 'png']]);
});

test('rejets : structure, types, URL, ordre et plafonds', () => {
  rejects((j) => (j.version = 2), /Version/);
  rejects((j) => (j.events = []), /vide/);
  rejects((j) => (j.events[0].type = 'hover'), /type inconnu/);
  rejects((j) => (j.events[0].url = 'ftp://x/y'), /http\(s\)/);
  rejects((j) => (j.events[1].t = 9_000_000), /horodatage/);
  rejects((j) => (j.events[2].t = 100), /décroît/);
  rejects((j) => (j.endedAt = '2026-10-09T10:33:00Z'), /trop longue/);
  rejects((j) => (j.events = Array.from({ length: TOUR_LIMITS.events + 1 }, (_, i) => ({ t: i, type: 'scroll' }))), /5000/);
});

test('rejets : captures', () => {
  rejects((j, f) => (f['s04.png'] = Buffer.from('<html>')), /Capture 1/);
  rejects((j) => (j.shots[1].id = 's04'), /en double/);
  rejects((j) => (j.events[4].shot = 'zzz'), /inconnue/);
});

test('URL réduites à origine + chemin, mot de passe jamais conservé, valeurs tronquées', () => {
  const { journal, files } = fakeTour();
  journal.events[4].url = 'https://user:pw@app.example.com/dashboard?token=abc#frag';
  journal.events[2] = { t: 5100, type: 'input', field: { label: 'Mot de passe', kind: 'password' }, value: 'secret' };
  journal.events[6].value = 'x'.repeat(TOUR_LIMITS.valueChars + 1);
  const { events } = parseTour(journal, files);
  assert.equal(events[4].url, 'https://app.example.com/dashboard');
  assert.deepEqual([events[2].masked, events[2].value], [true, undefined]);
  assert.equal(events[6].value.length, TOUR_LIMITS.valueChars);
});

test('envoi total limité à 100 Mo', () => {
  const { journal, files } = fakeTour();
  const big = Buffer.concat([files['s04.png'], Buffer.alloc(1_990_000)]);
  journal.shots = Array.from({ length: 51 }, (_, i) => ({ id: `b${i}`, t: i, url: journal.target, file: `b${i}.png` }));
  journal.events = journal.events.map(({ shot, ...e }) => e);
  const all = Object.fromEntries(journal.shots.map((s) => [s.file, big]));
  assert.throws(() => parseTour(journal, all), /100 Mo/);
});

test('maskText : e-mails réels, jetons, suites de chiffres', () => {
  assert.equal(maskText('demo@example.com'), 'demo@example.com');
  assert.equal(maskText('demo@mail.example.org'), 'demo@mail.example.org');
  assert.equal(maskText('ada@acme-corp.fr'), '[masqué]');
  assert.equal(maskText('ada@evil-example.com'), '[masqué]');
  assert.equal(maskText('carte 4111 1111 1111 1111 ok'), 'carte [masqué] ok');
  assert.equal(maskText('token ghp_abcdefghijklmnopqrstuvwxyz0123456789'), 'token [masqué]');
  assert.equal(maskText('Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk'), 'Bearer [masqué]');
  assert.equal(maskText('a'.repeat(32)), '[masqué]');
  assert.equal(maskText('a'.repeat(31)), 'a'.repeat(31));
  assert.equal(maskText('Ventes T3 2026-10-09'), 'Ventes T3 2026-10-09');
});

test('maskTour : masque value, note, title, texte de clic et libellé sans modifier l\'entrée', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);
  tour.events[1].value = 'ada@acme-corp.fr';
  tour.events[8].note = 'jeton ghp_abcdefghijklmnopqrstuvwxyz0123456789';
  tour.events[0].title = 'Compte 4111 1111 1111 1111';
  tour.events[3].target.text = 'ada@acme-corp.fr';
  tour.events[6].field.label = 'ada@acme-corp.fr';
  const masked = maskTour(tour);
  assert.equal(masked.events[1].value, '[masqué]');
  assert.equal(masked.events[8].note, 'jeton [masqué]');
  assert.equal(masked.events[0].title, 'Compte [masqué]');
  assert.equal(masked.events[3].target.text, '[masqué]');
  assert.equal(masked.events[6].field.label, '[masqué]');
  assert.equal(tour.events[1].value, 'ada@acme-corp.fr');
  assert.equal(masked.events[2].masked, true);
});
