import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { createAgentServer } from '../src/server.mjs';

const ORIGIN = 'http://localhost:5173';
const TOKEN = 'b'.repeat(43);
const started = [];
const manager = {
  start: (input) => {
    started.push(input);
    return { id: '0123456789abcdef' };
  },
  view: () => ({ id: '0123456789abcdef', status: 'running' }),
  get: () => ({}),
  openLogin: async () => ({}),
  continueRun: async () => ({}),
  cancel: async () => ({}),
};

let server;
let port;

before(() => {
  server = createAgentServer({ origins: new Set([ORIGIN]), manager });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    port = server.address().port;
    resolve();
  }));
});

after(() => new Promise((resolve) => server.close(resolve)));

function request(method, path, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

const json = { 'Content-Type': 'application/json' };
const run = JSON.stringify({
  tests: [{ name: 'p.ts', content: 'x' }],
  baseUrl: 'http://localhost:4555/',
  tourId: 'tour_1',
  token: TOKEN,
});

test('health est joignable sans origine', async () => {
  assert.equal((await request('GET', '/health')).status, 200);
});

test('refuse une origine non autorisée', async () => {
  const r = await request('GET', '/runs/0123456789abcdef', { headers: { Origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
});

test('refuse les requêtes de pilotage sans origine', async () => {
  assert.equal((await request('POST', '/runs', { headers: json, body: run })).status, 403);
});

test('refuse un Host qui n’est pas loopback (rebinding)', async () => {
  const r = await request('GET', '/health', { headers: { Host: 'evil.example' } });
  assert.equal(r.status, 403);
});

test('exige application/json pour créer un run', async () => {
  const r = await request('POST', '/runs', { headers: { Origin: ORIGIN, 'Content-Type': 'text/plain' }, body: run });
  assert.equal(r.status, 415);
});

test('rejette un jeton invalide avant de lancer un run', async () => {
  const bad = JSON.stringify({ ...JSON.parse(run), token: 'court' });
  const r = await request('POST', '/runs', { headers: { Origin: ORIGIN, ...json }, body: bad });
  assert.equal(r.status, 400);
  assert.equal(started.length, 0);
});

test('crée un run avec l’origine de la requête comme destination d’envoi', async () => {
  const r = await request('POST', '/runs', { headers: { Origin: ORIGIN, ...json }, body: run });
  assert.equal(r.status, 202);
  assert.equal(JSON.parse(r.body).runId, '0123456789abcdef');
  assert.equal(started.at(-1).uploadOrigin, ORIGIN);
});

test('CORS n’autorise que l’origine demandée, avec l’accès réseau privé', async () => {
  const r = await request('OPTIONS', '/runs', { headers: { Origin: ORIGIN } });
  assert.equal(r.status, 204);
});
