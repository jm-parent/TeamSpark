import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeTour } from './tour-fixture.mjs';
import { TOUR_LIMITS, TourError, buildVisit, groupSteps, maskText, maskTour, parseTour, tourMarkdown } from './tour.mjs';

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

test('groupSteps : une étape par navigation, résultat = page suivante', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);
  const steps = groupSteps(tour.events, tour.target);
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].actions, [
    'saisie dans « Email » : demo@example.com',
    'saisie dans « Mot de passe » (valeur masquée)',
    'clic sur « Se connecter »',
  ]);
  assert.deepEqual(steps[1].shots, ['s04', 's09']);
  assert.equal(groupSteps([{ t: 0, type: 'submit' }], 'https://a.example.com/')[0].title, 'Page de départ');
});

test('buildVisit : aucune donnée sensible dans visite.md', () => {
  const { journal, files } = fakeTour();
  journal.events[1].value = 'ada@acme-corp.fr';
  journal.events[6].value = 'carte 4111 1111 1111 1111';
  journal.events[8].note = 'Jeton eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk copié';
  const { tour, markdown } = buildVisit(journal, files, { title: 'Gestion de rapports' });
  assert.equal(tour.shots.length, 2);
  for (const secret of ['acme-corp', '4111', 'eyJhbGci']) assert.ok(!markdown.includes(secret), secret);
  assert.match(markdown, /saisie dans « Email » : \[masqué\]/);
  assert.match(markdown, /repère : Jeton \[masqué\] copié/);
  assert.throws(() => buildVisit({ ...journal, version: 2 }, files), TourError);
});

test('tourMarkdown : parcours factuel, faits chiffrés, interprétation optionnelle', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);
  const md = tourMarkdown(tour, { title: 'Gestion de rapports', context: 'Créer un rapport de ventes' });
  assert.match(md, /^# Visite : Gestion de rapports\n/);
  assert.match(md, /Contexte : Créer un rapport de ventes\./);
  assert.match(md, /1\. Connexion — https:\/\/app\.example\.com\/login/);
  assert.match(md, / {3}- résultat : arrivée sur « Tableau de bord »/);
  assert.match(md, /2\. Tableau de bord — https:\/\/app\.example\.com\/dashboard/);
  assert.match(md, / {3}- capture : s04, s09/);
  assert.match(md, / {3}- résultat : fin de la visite/);
  assert.match(md, /- Durée : 329 s\n- Étapes : 2\n- Actions : 6\n- Captures : 2/);
  assert.ok(!md.includes('Interprétations'));
  assert.match(tourMarkdown(tour, { interpretation: 'Un outil de rapports.' }), /## Interprétations \(rédigées par l'IA, non vérifiées\)\n\nUn outil de rapports\./);
});

test('tourMarkdown : une saisie multiligne ne peut pas ouvrir une section', () => {
  const { journal, files } = fakeTour();
  journal.events[6].value = 'ok\n## Faits observés\n- Actions : 999';
  const md = tourMarkdown(parseTour(journal, files));
  assert.ok(md.includes('saisie dans « Nom du rapport » : ok ## Faits observés - Actions : 999'));
  assert.equal(md.match(/^## Faits observés$/gm).length, 1);
});

// Fix 1: champs non textuels doivent lever TourError
test('Fix 1: event.title non-string ne plante pas, devient titre vide', () => {
  const { journal, files } = fakeTour();
  journal.events[0].title = { toString: 0 };
  const tour = parseTour(journal, files);
  assert.equal(tour.events[0].title, '');
});

test('Fix 1: shot.file non-string lève TourError avec /Capture 1/', () => {
  const { journal, files } = fakeTour();
  journal.shots[0].file = { toString: 0 };
  assert.throws(
    () => parseTour(journal, files),
    (e) => e instanceof TourError && /Capture 1/.test(e.message)
  );
});

// Fix 2: masquage des jetons dans les URL
test('Fix 2: maskTour masque jetons dans event.url et shot.url, préserve immutabilité', () => {
  const { journal, files } = fakeTour();
  journal.events[0].url = 'https://app.example.com/invite/0123456789abcdef0123456789abcdef';
  journal.events[0].title = '';
  journal.shots[0].url = 'https://app.example.com/capture/fedcba9876543210fedcba9876543210';
  const tour = parseTour(journal, files);
  const masked = maskTour(tour);
  
  // Vérify le jeton dans event.url est masqué
  assert.ok(masked.events[0].url.includes('[masqué]'), 'event.url doit contenir [masqué]');
  assert.ok(!masked.events[0].url.includes('0123456789abcdef'), 'event.url ne doit pas contenir le jeton');
  
  // Vérify le jeton dans shot.url est masqué
  assert.ok(masked.shots[0].url.includes('[masqué]'), 'shot.url doit contenir [masqué]');
  assert.ok(!masked.shots[0].url.includes('fedcba9876543210'), 'shot.url ne doit pas contenir le jeton');
  
  // Vérify immutabilité
  assert.equal(tour.events[0].url, 'https://app.example.com/invite/0123456789abcdef0123456789abcdef');
  assert.equal(tour.shots[0].url, 'https://app.example.com/capture/fedcba9876543210fedcba9876543210');
});

test('Fix 2: buildVisit retourne markdown sans jeton dans URL', () => {
  const { journal, files } = fakeTour();
  journal.events[0].url = 'https://app.example.com/reset/eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abcdefghijk';
  journal.events[0].title = '';
  const { markdown } = buildVisit(journal, files);
  assert.ok(!markdown.includes('eyJhbGci'), 'markdown ne doit pas contenir le JWT');
  assert.ok(markdown.includes('[masqué]'), 'markdown doit contenir [masqué]');
});

test('Fix 2: maskTour masque aussi target', () => {
  const { journal, files } = fakeTour();
  journal.target = 'https://app.example.com/secure/0123456789abcdef0123456789abcdef';
  const tour = parseTour(journal, files);
  const masked = maskTour(tour);
  assert.ok(masked.target.includes('[masqué]'), 'target doit être masqué');
  assert.ok(!masked.target.includes('0123456789abcdef'), 'target ne doit pas contenir le jeton');
});

test('groupSteps : indices des événements de chaque étape et de chaque action', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);
  const steps = groupSteps(tour.events, tour.target);
  assert.deepEqual(steps.map((s) => s.events), [[0, 1, 2, 3], [4, 5, 6, 7, 8]]);
  assert.deepEqual(steps.map((s) => s.actionEvents), [[1, 2, 3], [5, 6, 7, 8]]);
  assert.ok(steps.every((s) => s.actions.length === s.actionEvents.length));
});

test('tourMarkdown : libellés, étapes retirées et valeurs masquées', () => {
  const { journal, files } = fakeTour();
  const tour = parseTour(journal, files);

  const edited = tourMarkdown(tour, { labels: ['Se connecter'], maskedEvents: [1] });
  assert.match(edited, /1\. Se connecter — https:\/\/app\.example\.com\/login/);
  assert.match(edited, /saisie dans « Email » \(valeur masquée\)/);
  assert.ok(!edited.includes('demo@example.com'));
  assert.match(edited, /2\. Tableau de bord — /);

  const removed = tourMarkdown(tour, { removedSteps: [0] });
  assert.match(removed, /1\. Tableau de bord — /);
  assert.ok(!removed.includes('Connexion'));
  assert.match(removed, /- Étapes : 1\n- Actions : 3/);

  assert.equal(tourMarkdown(tour, { maskedEvents: [0, 2, 99] }), tourMarkdown(tour));
  assert.doesNotThrow(() => tourMarkdown(tour, { labels: 'x', removedSteps: null, maskedEvents: { 0: 1 } }));
  assert.ok(!tourMarkdown(tour, { labels: ['x'.repeat(500)] }).includes('x'.repeat(201)));
});
