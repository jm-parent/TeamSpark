import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './index.mjs';
import { createUsageStore } from './usage.mjs';
import { createSessions } from './sessions.mjs';
import { createAccessStore } from './access.mjs';
import { DEMO_JOB_ID, endJob } from './jobs.mjs';
import { storyboard } from './storyboard.fixture.mjs';
import { COOKIE, seal } from '@sparks/auth';

process.env.SESSION_SECRET = 'test-secret';
const here = dirname(fileURLToPath(import.meta.url));
const jobsDir = mkdtempSync(join(here, '.index-test-'));
const usageDir = mkdtempSync(join(here, '.index-test-usage-'));
const statsDir = mkdtempSync(join(here, '.index-test-stats-'));
const historyDir = mkdtempSync(join(here, '.index-test-history-'));
const accessDir = mkdtempSync(join(here, '.index-test-access-'));
after(() => {
  rmSync(jobsDir, { recursive: true, force: true });
  rmSync(usageDir, { recursive: true, force: true });
  rmSync(statsDir, { recursive: true, force: true });
  rmSync(historyDir, { recursive: true, force: true });
  rmSync(accessDir, { recursive: true, force: true });
});

const sessionCookie = (id) => `${COOKIE}=${seal({ token: `token-${id}`, id, login: `user${id}`, exp: Date.now() + 60_000 })}`;
const withSession = (app, id = 1) => ({
  request: (path, init = {}) => app.request(path, { ...init, headers: { cookie: sessionCookie(id), ...init.headers } }),
});
const JSON_HEADERS = { 'content-type': 'application/json' };

// Remplace le worker : écrit le storyboard puis termine le job, sans processus ni réseau.
const fakeWorker = ({ jobId, jobDir }) => {
  writeFileSync(join(jobDir, 'storyboard.json'), JSON.stringify(storyboard()));
  endJob(jobId, 'done');
};
// Par défaut tous les comptes de test sont autorisés ; les tests d’accès passent un store réel.
const allowAll = (store) => ({ ...store, isAllowed: async () => true });
const makeApp = (overrides = {}, id = 1) =>
  withSession(
    createApp({
      jobsDir,
      startWorker: fakeWorker,
      usageStore: createUsageStore({ dir: usageDir }),
      historyStore: createSessions({ dir: historyDir }),
      accessStore: allowAll(createAccessStore({ dir: accessDir })),
      admins: new Set(['user1']),
      ...overrides,
    }),
    id,
  );

const post = (app, path, body) =>
  app.request(`/api/sparkgen${path}`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) });

test('demande d’accès bêta : création, idempotence, limite et liste admin', async () => {
  const app = makeApp({ accessStore: createAccessStore({ dir: accessDir }) }, 20);
  const asJson = async (res) => ({ status: res.status, body: await res.json() });
  const send = (method, body) =>
    app.request(method === 'GET' ? '/api/sparkgen/access' : '/api/sparkgen/beta-request', {
      method,
      headers: JSON_HEADERS,
      body: body && JSON.stringify(body),
    });

  assert.deepEqual(await asJson(await send('GET')), {
    status: 200,
    body: { admin: false, allowed: false, request: null },
  });

  const created = await asJson(await send('POST', { message: 'Je veux tester' }));
  assert.equal(created.status, 201);
  assert.equal(created.body.request.login, 'user20');
  assert.equal(created.body.request.message, 'Je veux tester');

  const again = await asJson(await send('POST', { message: 'autre message' }));
  assert.equal(again.status, 200);
  assert.equal(again.body.request.requestedAt, created.body.request.requestedAt);
  assert.equal(again.body.request.message, 'Je veux tester');

  assert.equal((await asJson(await send('GET'))).body.request.requestedAt, created.body.request.requestedAt);

  const tooLong = await send('POST', { message: 'x'.repeat(501) });
  assert.equal(tooLong.status, 400);

  assert.equal((await app.request('/api/sparkgen/beta-requests')).status, 403);
  const listed = await asJson(await makeApp({}, 1).request('/api/sparkgen/beta-requests'));
  assert.equal(listed.status, 200);
  assert.ok(listed.body.requests.some((r) => r.login === 'user20' && r.message === 'Je veux tester'));
});

test('liste blanche : accès à l’API réservé aux comptes approuvés, approbation réservée aux admins', async () => {
  const accessStore = createAccessStore({ dir: accessDir });
  const as = (id) => makeApp({ accessStore }, id);
  const admin = as(1);
  const usage = (app) => app.request('/api/sparkgen/usage');
  const put = (app, account) => app.request(`/api/sparkgen/whitelist/${account}`, { method: 'PUT' });
  const del = (app, account) => app.request(`/api/sparkgen/whitelist/${account}`, { method: 'DELETE' });

  assert.equal((await post(as(60), '/beta-request', { message: 'Bonjour' })).status, 201);
  assert.equal((await usage(as(60))).status, 403);
  assert.equal((await put(as(60), '60')).status, 403);
  assert.equal((await put(admin, '999')).status, 404);

  assert.equal((await put(admin, '60')).status, 200);
  assert.equal((await usage(as(60))).status, 200);
  const access = await (await as(60).request('/api/sparkgen/access')).json();
  assert.deepEqual([access.admin, access.allowed, access.request.approved], [false, true, true]);

  assert.equal((await put(as(61), '60')).status, 403);
  assert.equal((await del(admin, '60')).status, 200);
  assert.equal((await usage(as(60))).status, 403);
  assert.equal((await usage(admin)).status, 200);
});

test('un script valide crée un job et expose le storyboard', async () => {
  const app = makeApp();
  const res = await post(app, '/storyboards', { script: 'Mon script' });
  assert.equal(res.status, 202);
  const { id } = await res.json();
  const job = await (await app.request(`/api/sparkgen/jobs/${id}`)).json();
  assert.equal(job.status, 'done');
  assert.equal(job.storyboard.scenes.length, 2);
});

test('l’exemple préconstruit crée un job terminé avec le storyboard interactif météo', async () => {
  const app = makeApp();
  const res = await app.request('/api/sparkgen/storyboards/example', { method: 'POST' });
  assert.equal(res.status, 202);
  const { id } = await res.json();
  const job = await (await app.request(`/api/sparkgen/jobs/${id}`)).json();
  assert.equal(job.status, 'done');
  assert.equal(job.storyboard.scenes.find((s) => s.type === 'interactive').choix.length, 2);
});

test('l’exemple à embranchements crée un job terminé avec deux fins', async () => {
  const app = makeApp();
  const res = await app.request('/api/sparkgen/storyboards/example/embranchements', { method: 'POST' });
  assert.equal(res.status, 202);
  const { id } = await res.json();
  const job = await (await app.request(`/api/sparkgen/jobs/${id}`)).json();
  assert.equal(job.status, 'done');
  assert.equal(job.storyboard.scenes.filter((s) => s.suivant === null).length, 2);
});

test('un script vide ou trop long est refusé avec 400', async () => {
  const app = makeApp();
  assert.equal((await post(app, '/storyboards', { script: '   ' })).status, 400);
  assert.equal((await post(app, '/storyboards', {})).status, 400);
  const long = await post(app, '/storyboards', { script: 'x'.repeat(8001) });
  assert.equal(long.status, 400);
  assert.match((await long.json()).error, /8000/);
});

test('un lancement de worker qui échoue libère le compte', async () => {
  const app = makeApp({ startWorker: () => { throw new Error('Jeton Copilot absent.'); } }, 7);
  assert.equal((await post(app, '/storyboards', { script: 'a' })).status, 500);
  const retry = makeApp({}, 7);
  assert.equal((await post(retry, '/storyboards', { script: 'a' })).status, 202);
});

test('un nouveau script remplace la génération en cours du compte', async () => {
  const app = makeApp({ startWorker: () => {} }, 8);
  const first = await (await post(app, '/storyboards', { script: 'a' })).json();
  const res = await post(app, '/storyboards', { script: 'b' });
  assert.equal(res.status, 202);
  const old = await (await app.request(`/api/sparkgen/jobs/${first.id}`)).json();
  assert.equal(old.status, 'cancelled');
});

test('annuler un job en cours le passe en « cancelled » et libère le compte ; la fin du worker ne le change pas', async () => {
  let finish;
  const app = makeApp({ startWorker: ({ jobId }) => (finish = () => endJob(jobId, 'done')) }, 9);
  const { id } = await (await post(app, '/storyboards', { script: 'a' })).json();
  const res = await app.request(`/api/sparkgen/jobs/${id}/cancel`, { method: 'POST' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, 'cancelled');
  finish();
  assert.equal((await (await app.request(`/api/sparkgen/jobs/${id}`)).json()).status, 'cancelled');
  assert.equal((await post(app, '/storyboards', { script: 'b' })).status, 202);
});

test('annuler un job terminé est sans effet ; le job d’un autre compte est introuvable', async () => {
  const owner = makeApp({}, 10);
  const { id } = await (await post(owner, '/storyboards', { script: 'a' })).json();
  assert.equal((await (await owner.request(`/api/sparkgen/jobs/${id}/cancel`, { method: 'POST' })).json()).status, 'done');
  assert.equal((await makeApp({}, 11).request(`/api/sparkgen/jobs/${id}/cancel`, { method: 'POST' })).status, 404);
});

test('un job inconnu renvoie 404 ; sans session, 401 ; un autre compte ne le voit pas', async () => {
  const owner = makeApp();
  assert.equal((await owner.request(`/api/sparkgen/jobs/${randomUUID()}`)).status, 404);
  assert.equal((await createApp({ jobsDir, startWorker: fakeWorker }).request('/api/sparkgen/jobs/abc')).status, 401);

  const { id } = await (await post(owner, '/storyboards', { script: 'Mon script' })).json();
  assert.equal((await makeApp({}, 2).request(`/api/sparkgen/jobs/${id}`)).status, 404);
  assert.equal((await owner.request(`/api/sparkgen/jobs/${id}`)).status, 200);
});

test('le job de démo est lisible par tous les comptes, jamais modifiable par eux', async () => {
  mkdirSync(join(jobsDir, DEMO_JOB_ID), { recursive: true });
  writeFileSync(join(jobsDir, DEMO_JOB_ID, 'storyboard.json'), JSON.stringify(storyboard()));
  const visitor = makeApp({}, 20);
  assert.deepEqual(await (await visitor.request('/api/sparkgen/demo')).json(), { available: true, id: DEMO_JOB_ID });
  assert.equal((await visitor.request(`/api/sparkgen/jobs/${DEMO_JOB_ID}`)).status, 200);
  assert.equal((await visitor.request(`/api/sparkgen/jobs/${DEMO_JOB_ID}/video`)).status, 200);
  assert.equal((await visitor.request(`/api/sparkgen/jobs/${DEMO_JOB_ID}/cancel`, { method: 'POST' })).status, 404);
});

test('améliorer le script renvoie le texte du modèle, sans bloc Markdown', async () => {
  const seen = [];
  const app = makeApp({ improveScript: async ({ prompt }) => (seen.push(prompt), '```\nThème : néon\nScène 1 (8 s) : …\n```') }, 3);
  const res = await post(app, '/script/improve', { script: 'brouillon' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).script, 'Thème : néon\nScène 1 (8 s) : …');
  assert.match(seen[0], /brouillon/);
});

test('améliorer : script vide → 400, échec du modèle → 502, une seule requête à la fois par compte', async () => {
  assert.equal((await post(makeApp(), '/script/improve', { script: '' })).status, 400);
  assert.equal((await post(makeApp({ improveScript: async () => { throw new Error('boom'); } }, 4), '/script/improve', { script: 'a' })).status, 502);
  assert.equal((await post(makeApp({ improveScript: async () => '  ' }, 5), '/script/improve', { script: 'a' })).status, 502);

  let release;
  const slow = makeApp({ improveScript: () => new Promise((res) => (release = () => res('ok'))) }, 6);
  const first = post(slow, '/script/improve', { script: 'a' });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((await post(slow, '/script/improve', { script: 'a' })).status, 409);
  release();
  assert.equal((await first).status, 200);
});

// Worker factice : signale ses appels IA et leurs durées, termine le job puis appelle onEnd, comme le runner.
const usageWorker = (calls, timings = []) => ({ jobId, jobDir, onEvent, onEnd }) => {
  writeFileSync(join(jobDir, 'storyboard.json'), JSON.stringify(storyboard()));
  for (const call of calls) onEvent({ type: 'usage', ...call });
  for (const timing of timings) onEvent({ type: 'timing', ...timing });
  endJob(jobId, 'done');
  onEnd(true);
};
// L'archive d'un job part après la fin du job : on attend qu'elle soit écrite.
const waitFor = async (check) => {
  for (let i = 0; i < 50; i++) {
    const value = await check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('délai dépassé');
};

test('la consommation d’une génération est archivée et visible par son compte seulement', async () => {
  const calls = [
    { step: 'plan', model: 'm', inputTokens: 100, outputTokens: 50, totalNanoAiu: 2_000_000_000 },
    { step: 'scene-1', model: 'm', inputTokens: 10, outputTokens: 5, totalNanoAiu: 500_000_000 },
  ];
  const owner = makeApp({ startWorker: usageWorker(calls) }, 12);
  assert.equal((await post(owner, '/storyboards', { script: 'a' })).status, 202);
  const usage = await waitFor(async () => {
    const body = await (await owner.request('/api/sparkgen/usage')).json();
    return body.records.length ? body : null;
  });
  assert.equal(usage.records[0].kind, 'storyboard');
  assert.equal(usage.records[0].status, 'done');
  assert.equal(usage.records[0].scenes, 2);
  assert.equal(usage.records[0].calls, 2);
  assert.equal(usage.totals.inputTokens, 110);
  assert.equal(usage.totals.aiu, 2.5);
  assert.equal(usage.records[0].byStep.plan.aiu, 2);
  assert.equal(usage.records[0].byStep.scene.calls, 1);
  assert.equal(usage.admin, false);
  assert.equal((await (await makeApp({}, 13).request('/api/sparkgen/usage')).json()).records.length, 0);
});

test('une amélioration est archivée, même en échec ; statistiques et CSV réservés aux administrateurs', async () => {
  const statsStore = createUsageStore({ dir: statsDir });
  const ok = makeApp({
    usageStore: statsStore,
    improveScript: async ({ onUsage }) => {
      onUsage({ step: 'improve', model: 'm', inputTokens: 1, outputTokens: 2, totalNanoAiu: 1_000_000_000 });
      return 'Texte amélioré';
    },
  }, 14);
  assert.equal((await post(ok, '/script/improve', { script: 'a' })).status, 200);
  assert.equal((await post(makeApp({ usageStore: statsStore, improveScript: async () => { throw new Error('boom'); } }, 15), '/script/improve', { script: 'a' })).status, 502);

  const admin = makeApp({ usageStore: statsStore }, 1);
  assert.equal((await admin.request('/api/sparkgen/usage').then((r) => r.json())).admin, true);
  // Une génération chronométrée (plan 1,5 s, scène 1 : 0,8 s) rejoint les archives avant de lire les moyennes.
  const timed = makeApp({ usageStore: statsStore, startWorker: usageWorker([
    { step: 'plan', model: 'm', inputTokens: 1, outputTokens: 1, totalNanoAiu: 2_000_000_000 },
    { step: 'scene-1', model: 'm', inputTokens: 1, outputTokens: 1, totalNanoAiu: 4_000_000_000 },
  ], [{ step: 'plan', durationMs: 1500 }, { step: 'scene-1', durationMs: 800 }]) }, 16);
  assert.equal((await post(timed, '/storyboards', { script: 'a' })).status, 202);
  const stats = await waitFor(async () => {
    const body = await (await admin.request('/api/sparkgen/admin/stats')).json();
    return body.averages.storyboard.samples === 1 ? body : null;
  });
  const byLogin = Object.fromEntries(stats.byLogin.map((r) => [r.login, r]));
  assert.equal(byLogin.user14.calls, 1);
  assert.equal(byLogin.user14.aiu, 1);
  assert.equal(byLogin.user15.generations, 1);
  assert.equal(byLogin.user15.calls, 0);
  // Deux améliorations archivées (une en échec à 0 AIU) : moyenne 0,5 AIU ; seule la réussie a une durée.
  assert.equal(stats.averages.improve.aiu, 0.5);
  assert.equal(stats.averages.improve.samples, 2);
  assert.equal(stats.averages.improve.timed, 1);
  assert.equal(stats.averages.creation.aiu, 2);
  assert.equal(stats.averages.creation.ms, 1500);
  assert.equal(stats.averages.storyboard.aiu, 6);
  assert.equal(stats.averages.storyboard.timed, 1);
  assert.equal(stats.averages.maquette.aiu, 4);
  assert.equal(stats.averages.maquette.ms, 800);
  assert.deepEqual(stats.averages.scenes, [{ scene: 1, aiu: 4, samples: 1 }]);

  assert.equal((await makeApp({}, 14).request('/api/sparkgen/admin/stats')).status, 403);

  const csv = await admin.request('/api/sparkgen/admin/stats?format=csv');
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  const bytes = Buffer.from(await csv.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.match(bytes.toString('utf8'), /^\uFEFFdate;login;type;statut;scenes;appels;jetons_entree;jetons_sortie;aiu\r\n.*;user14;improve;done;0;1;1;2;1,0000\r\n/s);
});

const send = (app, method, path, body) =>
  app.request(`/api/sparkgen${path}`, { method, headers: JSON_HEADERS, body: JSON.stringify(body) });
const createJob = async (app) => (await (await post(app, '/storyboards', { script: 'a' })).json()).id;
// Les tests de maquettes partent d'un design validé ; le flux avant validation est couvert à part.
const doneJob = async (app) => {
  const id = await createJob(app);
  assert.equal((await send(app, 'POST', `/jobs/${id}/theme/validate`)).status, 200);
  return id;
};
const jobOf = async (app, id) => (await app.request(`/api/sparkgen/jobs/${id}`)).json();

test('le design doit être validé avant toute maquette, puis la validation débloque la génération', async () => {
  const planOnly = ({ jobId, jobDir }) => {
    writeFileSync(join(jobDir, 'storyboard.json'), JSON.stringify({ ...storyboard(), themeValidated: false }));
    endJob(jobId, 'done');
  };
  const app = makeApp({ startWorker: planOnly }, 60);
  const id = await createJob(app);
  assert.equal((await jobOf(app, id)).storyboard.themeValidated, false);
  assert.equal((await send(app, 'POST', `/jobs/${id}/mockups/regenerate`)).status, 409);
  assert.equal((await send(app, 'POST', `/jobs/${id}/scenes/s1/regenerate`)).status, 409);
  const validated = await send(app, 'POST', `/jobs/${id}/theme/validate`);
  assert.equal(validated.status, 200);
  assert.equal((await jobOf(app, id)).storyboard.themeValidated, true);
  assert.equal((await send(app, 'POST', `/jobs/${id}/mockups/regenerate`)).status, 202);
});

test('modifier une scène enregistre description, durée et palette ; les autres scènes ne bougent pas', async () => {
  const app = makeApp({}, 20);
  const id = await doneJob(app);
  const res = await send(app, 'PATCH', `/jobs/${id}/scenes/s1`, { description: '  Nouvelle  ', duree: 12, palette: ['#ff0000', '#00ff00'] });
  assert.equal(res.status, 200);
  const { scene } = await res.json();
  assert.equal(scene.description, 'Nouvelle');
  assert.equal(scene.duree, 12);
  assert.deepEqual(scene.palette, ['#ff0000', '#00ff00']);
  const { storyboard: saved } = await jobOf(app, id);
  assert.equal(saved.scenes[0].description, 'Nouvelle');
  assert.equal(saved.scenes[1].description, 'Description s2');
});

test('modifier une scène refuse les valeurs invalides, une scène absente ou un autre compte', async () => {
  const app = makeApp({}, 21);
  const id = await doneJob(app);
  const path = `/jobs/${id}/scenes/s1`;
  assert.equal((await send(app, 'PATCH', path, { description: '   ' })).status, 400);
  const long = await send(app, 'PATCH', path, { description: 'x'.repeat(1001) });
  assert.equal(long.status, 400);
  assert.match((await long.json()).error, /1000/);
  assert.equal((await send(app, 'PATCH', path, { duree: 1 })).status, 400);
  assert.equal((await send(app, 'PATCH', path, { palette: ['#ff0000', '#00ff00', '#0000ff'] })).status, 400);
  assert.equal((await send(app, 'PATCH', path, { palette: ['rouge'] })).status, 400);
  assert.equal((await send(app, 'PATCH', `/jobs/${id}/scenes/zz`, { duree: 6 })).status, 404);
  assert.equal((await send(makeApp({}, 22), 'PATCH', path, { duree: 6 })).status, 404);
  assert.equal((await jobOf(app, id)).storyboard.scenes[0].description, 'Description s1');
});

test('pendant une génération, les modifications de scène sont acceptées', async () => {
  let hold = false;
  const app = makeApp({ startWorker: (args) => { if (!hold) fakeWorker(args); } }, 23);
  const id = await doneJob(app);
  hold = true;
  assert.equal((await send(app, 'POST', `/jobs/${id}/scenes/s1/regenerate`)).status, 202);
  assert.equal((await send(app, 'PATCH', `/jobs/${id}/scenes/s1`, { duree: 6 })).status, 200);
  assert.equal((await send(app, 'PATCH', `/jobs/${id}/scenes/s1`, { position: { x: 5, y: 6 } })).status, 200);
  const saved = (await jobOf(app, id)).storyboard.scenes[0];
  assert.equal(saved.duree, 6);
  assert.deepEqual(saved.position, { x: 5, y: 6 });
});

test('une scène devient interactive avec deux choix ; repasser en scène retire les choix', async () => {
  const app = makeApp({}, 24);
  const id = await doneJob(app);
  const path = `/jobs/${id}/scenes/s1`;
  const choix = [{ libelle: 'A', cible: 's2' }, { libelle: 'B', cible: 's2' }];
  const asInteractive = await send(app, 'PATCH', path, { type: 'interactive', choix });
  assert.equal(asInteractive.status, 200);
  assert.equal((await asInteractive.json()).scene.type, 'interactive');
  assert.equal((await jobOf(app, id)).storyboard.scenes[0].type, 'interactive');

  assert.equal((await send(app, 'PATCH', path, { type: 'interactive', choix: [{ libelle: 'A', cible: 's2' }] })).status, 400);
  assert.equal((await send(app, 'PATCH', path, { type: 'interactive', choix: [{ libelle: 'A', cible: 'zz' }, { libelle: 'B', cible: 's2' }] })).status, 400);

  const back = await send(app, 'PATCH', path, { type: 'scene' });
  assert.equal(back.status, 200);
  const scene = (await back.json()).scene;
  assert.equal(scene.type, undefined);
  assert.equal(scene.choix, undefined);
});

test('une scène interactive accepte de 2 à 4 choix', async () => {
  const app = makeApp({}, 24);
  const id = await doneJob(app);
  const path = `/jobs/${id}/scenes/s1`;
  const choix = (n) => Array.from({ length: n }, (_, i) => ({ libelle: `C${i}`, cible: 's2' }));
  assert.equal((await send(app, 'PATCH', path, { type: 'interactive', choix: choix(4) })).status, 200);
  assert.equal((await send(app, 'PATCH', path, { type: 'interactive', choix: choix(5) })).status, 400);
});

test('la position d’une scène est enregistrée et validée', async () => {
  const app = makeApp({}, 24);
  const id = await doneJob(app);
  const path = `/jobs/${id}/scenes/s1`;
  assert.equal((await send(app, 'PATCH', path, { position: { x: 120, y: 40 } })).status, 200);
  assert.deepEqual((await jobOf(app, id)).storyboard.scenes[0].position, { x: 120, y: 40 });
  assert.equal((await send(app, 'PATCH', path, { position: { x: 'a', y: 1 } })).status, 400);
});

test('suivant pointe vers une scène existante ; la chaîne vide rétablit la scène suivante par défaut', async () => {
  const app = makeApp({}, 25);
  const id = await doneJob(app);
  const path = `/jobs/${id}/scenes/s1`;
  assert.equal((await send(app, 'PATCH', path, { suivant: 'zz' })).status, 400);
  assert.equal((await send(app, 'PATCH', path, { suivant: 's2' })).status, 200);
  assert.equal((await jobOf(app, id)).storyboard.scenes[0].suivant, 's2');

  const reset = await send(app, 'PATCH', path, { suivant: '' });
  assert.equal(reset.status, 200);
  assert.equal((await reset.json()).scene.suivant, undefined);
  assert.equal((await jobOf(app, id)).storyboard.scenes[0].suivant, undefined);

  const end = await send(app, 'PATCH', path, { suivant: null });
  assert.equal(end.status, 200);
  assert.equal((await jobOf(app, id)).storyboard.scenes[0].suivant, null);
});

test('PUT sorties enregistre les fins ; une fin mal formée est refusée ; un autre compte ne voit rien', async () => {
  const app = makeApp({}, 27);
  const id = await doneJob(app);
  const path = `/jobs/${id}/sorties`;
  const ok = await send(app, 'PUT', path, { sorties: [{ id: 'f1', titre: 'Fin A' }, { id: 'f2', titre: 'Fin B', suivant: 's1' }] });
  assert.equal(ok.status, 200);
  assert.deepEqual((await ok.json()).sorties.map((o) => o.id), ['f1', 'f2']);
  assert.deepEqual((await jobOf(app, id)).storyboard.sorties.map((o) => o.id), ['f1', 'f2']);

  assert.equal((await send(app, 'PUT', path, { sorties: 'pas une liste' })).status, 400);
  assert.equal((await send(app, 'PUT', path, { sorties: [{ id: 'f3', titre: 'Fin C', suivant: 'zz' }] })).status, 400);
  assert.equal((await send(makeApp({}, 28), 'PUT', path, { sorties: [] })).status, 404);
  assert.deepEqual((await jobOf(app, id)).storyboard.sorties.map((o) => o.id), ['f1', 'f2']);
});

test('PUT sorties est accepté pendant une génération (structure seulement)', async () => {
  let hold = false;
  const app = makeApp({ startWorker: (args) => { if (!hold) fakeWorker(args); } }, 29);
  const id = await doneJob(app);
  const sorties = [{ id: 'f1', titre: 'Fin A' }];
  assert.equal((await send(app, 'PUT', `/jobs/${id}/sorties`, { sorties })).status, 200);
  hold = true;
  assert.equal((await send(app, 'POST', `/jobs/${id}/scenes/s1/regenerate`)).status, 202);
  assert.equal((await send(app, 'PUT', `/jobs/${id}/sorties`, { sorties: [...sorties, { id: 'f2', titre: 'Fin B', suivant: 's1' }] })).status, 200);
  assert.deepEqual((await jobOf(app, id)).storyboard.sorties.map((o) => o.id), ['f1', 'f2']);
});

test('supprimer une scène visée par une fin ou un choix est refusé (409)', async () => {
  const app = makeApp({}, 30);
  const id = await doneJob(app);
  assert.equal((await send(app, 'PUT', `/jobs/${id}/sorties`, { sorties: [{ id: 'f1', titre: 'Fin', suivant: 's2' }] })).status, 200);
  const blocked = await send(app, 'DELETE', `/jobs/${id}/scenes/s2`);
  assert.equal(blocked.status, 409);
  assert.match((await blocked.json()).error, /Fin/);
  assert.deepEqual((await jobOf(app, id)).storyboard.scenes.map((s) => s.id), ['s1', 's2']);
});

test('GET interactif annonce le nombre de segments prévus, avant toute génération', async () => {
  const app = makeApp({}, 31);
  const id = await doneJob(app);
  const first = await (await app.request(`/api/sparkgen/jobs/${id}/interactive`)).json();
  assert.equal(first.interactive, null);
  assert.equal(first.segments, 1);

  assert.equal((await send(app, 'PATCH', `/jobs/${id}/scenes/s1`, { type: 'interactive', choix: [{ libelle: 'A', cible: 's2' }, { libelle: 'B', cible: 's2' }] })).status, 200);
  const split = await (await app.request(`/api/sparkgen/jobs/${id}/interactive`)).json();
  assert.equal(split.segments, 2);
});

test('insérer une scène vide à une position donnée, ou en fin de liste', async () => {
  const app = makeApp({}, 26);
  const id = await doneJob(app);
  const res = await send(app, 'POST', `/jobs/${id}/scenes`, { index: 1 });
  assert.equal(res.status, 201);
  const { scene } = await res.json();
  assert.match(scene.id, /^s[0-9a-f]{8}$/);
  assert.equal(scene.titre, 'Nouvelle scène');
  assert.equal(scene.duree, 5);
  const { storyboard: saved } = await jobOf(app, id);
  assert.deepEqual(saved.scenes.map((s) => s.id), ['s1', scene.id, 's2']);
  assert.equal(saved.scenes[2].description, 'Description s2');
  // La scène libre n'a ni entrée ni sortie ; la chaîne s1 → s2 est préservée.
  assert.equal(scene.suivant, null);
  assert.equal(saved.scenes[1].suivant, null);
  assert.equal(saved.scenes[0].suivant, 's2');
  assert.equal(saved.scenes.some((s) => s.suivant === scene.id), false);
  const end = await (await send(app, 'POST', `/jobs/${id}/scenes`, { index: 3 })).json();
  const withEnd = (await jobOf(app, id)).storyboard.scenes;
  assert.equal(withEnd.length, 4);
  assert.equal(withEnd[2].suivant, null);
  assert.equal(withEnd[3].id, end.scene.id);
  assert.equal(withEnd[3].suivant, null);
  assert.equal(withEnd.some((s) => s.suivant === end.scene.id), false);
});

test('insérer une scène refuse une position invalide, douze scènes ou un autre compte', async () => {
  const app = makeApp({}, 27);
  const id = await doneJob(app);
  for (const index of [0, -1, 3, 1.5, '1', undefined]) {
    assert.equal((await send(app, 'POST', `/jobs/${id}/scenes`, { index })).status, 400);
  }
  assert.equal((await send(makeApp({}, 28), 'POST', `/jobs/${id}/scenes`, { index: 0 })).status, 404);
  assert.equal((await jobOf(app, id)).storyboard.scenes.length, 2);

  const full = makeApp({
    startWorker: ({ jobId, jobDir }) => {
      const scenes = Array.from({ length: 12 }, (_, i) => ({ ...storyboard().scenes[0], id: `n${i}` }));
      writeFileSync(join(jobDir, 'storyboard.json'), JSON.stringify(storyboard(scenes)));
      endJob(jobId, 'done');
    },
  }, 29);
  const fullId = await doneJob(full);
  const res = await send(full, 'POST', `/jobs/${fullId}/scenes`, { index: 1 });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /12/);
});

test('insérer une scène pendant une génération est accepté (201)', async () => {
  let hold = false;
  const app = makeApp({ startWorker: (args) => { if (!hold) fakeWorker(args); } }, 30);
  const id = await doneJob(app);
  hold = true;
  assert.equal((await send(app, 'POST', `/jobs/${id}/scenes/s1/regenerate`)).status, 202);
  const inserted = await send(app, 'POST', `/jobs/${id}/scenes`, { index: 1 });
  assert.equal(inserted.status, 201);
  assert.equal('html' in (await inserted.json()).scene, false);
});

test('réordonner les scènes enregistre le nouvel ordre ; un ordre incomplet ou inconnu est refusé', async () => {
  const app = makeApp({}, 31);
  const id = await doneJob(app);
  const path = `/jobs/${id}/scenes/order`;
  assert.equal((await send(app, 'PUT', path, { ids: ['s1'] })).status, 400);
  assert.equal((await send(app, 'PUT', path, { ids: ['s1', 's1'] })).status, 400);
  assert.equal((await send(app, 'PUT', path, { ids: ['s1', 'zz'] })).status, 400);
  assert.equal((await send(app, 'PUT', path, {})).status, 400);
  assert.equal((await send(makeApp({}, 32), 'PUT', path, { ids: ['s2', 's1'] })).status, 404);
  assert.deepEqual((await jobOf(app, id)).storyboard.scenes.map((s) => s.id), ['s1', 's2']);

  const res = await send(app, 'PUT', path, { ids: ['s2', 's1'] });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).scenes.map((s) => s.id), ['s2', 's1']);
  const { storyboard: saved } = await jobOf(app, id);
  assert.deepEqual(saved.scenes.map((s) => s.id), ['s2', 's1']);
  assert.equal(saved.scenes[0].description, 'Description s2');
});

test('réordonner les scènes est accepté pendant une génération', async () => {
  let hold = false;
  const app = makeApp({ startWorker: (args) => { if (!hold) fakeWorker(args); } }, 33);
  const id = await doneJob(app);
  hold = true;
  assert.equal((await send(app, 'POST', `/jobs/${id}/scenes/s1/regenerate`)).status, 202);
  assert.equal((await send(app, 'PUT', `/jobs/${id}/scenes/order`, { ids: ['s2', 's1'] })).status, 200);
  assert.deepEqual((await jobOf(app, id)).storyboard.scenes.map((s) => s.id), ['s2', 's1']);
});

test('supprimer une scène la retire de la maquette ; la dernière scène ne peut pas être supprimée', async () => {
  const app = makeApp({}, 40);
  const id = await doneJob(app);
  assert.equal((await send(makeApp({}, 41), 'DELETE', `/jobs/${id}/scenes/s1`)).status, 404);
  assert.equal((await send(app, 'DELETE', `/jobs/${id}/scenes/zz`)).status, 404);

  const res = await send(app, 'DELETE', `/jobs/${id}/scenes/s1`);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).scenes.map((s) => s.id), ['s2']);
  const { storyboard: saved } = await jobOf(app, id);
  assert.deepEqual(saved.scenes.map((s) => s.id), ['s2']);
  assert.equal(saved.scenes[0].description, 'Description s2');

  const last = await send(app, 'DELETE', `/jobs/${id}/scenes/s2`);
  assert.equal(last.status, 400);
  assert.match((await last.json()).error, /au moins une scène/);
  assert.deepEqual((await jobOf(app, id)).storyboard.scenes.map((s) => s.id), ['s2']);
});

test('supprimer une scène est accepté pendant une génération', async () => {
  let hold = false;
  const app = makeApp({ startWorker: (args) => { if (!hold) fakeWorker(args); } }, 42);
  const id = await doneJob(app);
  hold = true;
  assert.equal((await send(app, 'POST', `/jobs/${id}/scenes/s1/regenerate`)).status, 202);
  assert.equal((await send(app, 'DELETE', `/jobs/${id}/scenes/s2`)).status, 200);
  assert.deepEqual((await jobOf(app, id)).storyboard.scenes.map((s) => s.id), ['s1']);
});

test('régénérer une maquette remet le job en file en mode scène ; une seconde demande est refusée', async () => {
  const calls = [];
  let hold = false;
  const app = makeApp({ startWorker: (args) => { calls.push(args); if (!hold) fakeWorker(args); } }, 24);
  const id = await doneJob(app);
  hold = true;
  const res = await send(app, 'POST', `/jobs/${id}/scenes/s2/regenerate`);
  assert.equal(res.status, 202);
  const last = calls.at(-1);
  assert.equal(last.mode, 'scene');
  assert.deepEqual(JSON.parse(readFileSync(join(last.jobDir, 'scene.json'), 'utf8')), { sceneId: 's2' });
  assert.equal((await jobOf(app, id)).status, 'queued');
  assert.equal((await send(app, 'POST', `/jobs/${id}/scenes/s2/regenerate`)).status, 409);
  assert.equal((await send(app, 'POST', `/jobs/${id}/scenes/zz/regenerate`)).status, 404);
});

test('affiner une description renvoie la proposition sans rien enregistrer', async () => {
  const seen = [];
  const app = makeApp({ improveScript: async ({ prompt }) => (seen.push(prompt), 'Description affinée') }, 25);
  const id = await doneJob(app);
  const res = await send(app, 'POST', `/jobs/${id}/scenes/s1/refine`, { description: 'Texte brut' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).description, 'Description affinée');
  assert.match(seen[0], /Texte brut/);
  assert.equal((await jobOf(app, id)).storyboard.scenes[0].description, 'Description s1');
  await send(app, 'POST', `/jobs/${id}/scenes/s1/refine`, {});
  assert.match(seen[1], /Description s1/);
});

test('affiner : réponse vide ou échec du modèle → 502, description trop longue → 400', async () => {
  const empty = makeApp({ improveScript: async () => '  ' }, 26);
  const failing = makeApp({ improveScript: async () => { throw new Error('boom'); } }, 27);
  const idEmpty = await doneJob(empty);
  const idFailing = await doneJob(failing);
  assert.equal((await send(empty, 'POST', `/jobs/${idEmpty}/scenes/s1/refine`, {})).status, 502);
  assert.equal((await send(failing, 'POST', `/jobs/${idFailing}/scenes/s1/refine`, {})).status, 502);
  const tooLong = await send(empty, 'POST', `/jobs/${idEmpty}/scenes/s1/refine`, { description: 'x'.repeat(1001) });
  assert.equal(tooLong.status, 400);
  assert.equal((await send(empty, 'POST', `/jobs/${idEmpty}/scenes/zz/refine`, {})).status, 404);
});

test('affiner une scène interactive propose aussi les libellés des choix ; une réponse sans choix valides garde la description seule', async () => {
  let reply = 'DESCRIPTION:\nDeux portes au fond.\nCHOIX:\n- Porte rouge\n- Porte bleue';
  const app = makeApp({ improveScript: async () => reply }, 40);
  const id = await doneJob(app);
  assert.equal((await send(app, 'PATCH', `/jobs/${id}/scenes/s1`, { type: 'interactive', choix: [{ libelle: 'A', cible: 's2' }, { libelle: 'B', cible: null }] })).status, 200);
  const res = await send(app, 'POST', `/jobs/${id}/scenes/s1/refine`, { description: 'Deux portes' });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { description: 'Deux portes au fond.', choix: ['Porte rouge', 'Porte bleue'] });

  reply = 'DESCRIPTION:\nUne seule porte.\nCHOIX:\n- Seule';
  const one = await (await send(app, 'POST', `/jobs/${id}/scenes/s1/refine`, { description: 'Une porte' })).json();
  assert.deepEqual(one, { description: 'Une seule porte.' });
});

test('affiner propose une durée seulement si elle est dans les bornes de scène', async () => {
  let reply = 'DESCRIPTION:\nUne porte qui s’ouvre.\nDUREE: 12';
  const app = makeApp({ improveScript: async () => reply }, 41);
  const id = await doneJob(app);
  const ok = await (await send(app, 'POST', `/jobs/${id}/scenes/s1/refine`, { description: 'Porte' })).json();
  assert.deepEqual(ok, { description: 'Une porte qui s’ouvre.', duree: 12 });

  reply = 'DESCRIPTION:\nUne porte.\nDUREE: 999';
  const far = await (await send(app, 'POST', `/jobs/${id}/scenes/s1/refine`, { description: 'Porte' })).json();
  assert.deepEqual(far, { description: 'Une porte.' });
});
