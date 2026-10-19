import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOUNDRY_DEPLOYMENT, FOUNDRY_TIER, FOUNDRY_TOKEN, authOptions, foundryEnabled, foundryProvider } from './foundry.mjs';
import { createAllowlist, memoryStore, normalizeLogin, parseLogins } from './allowlist.mjs';
import { listModels } from './models.mjs';
import { denied } from './runner.mjs';

test('foundryEnabled : actif seulement avec un endpoint', () => {
  assert.equal(foundryEnabled({}), false);
  assert.equal(foundryEnabled({ FOUNDRY_ENDPOINT: 'https://x' }), true);
});

test('logins : normalisés, invalides rejetés', () => {
  assert.equal(normalizeLogin(' Jeanmarie-Parent_exakisc '), 'jeanmarie-parent_exakisc');
  assert.equal(normalizeLogin('a b'), undefined);
  assert.equal(normalizeLogin('../x'), undefined);
  assert.deepEqual(parseLogins('Alice, bob,,!!'), ['alice', 'bob']);
});

test('allowlist : vide = personne, ajout/suppression insensibles à la casse, erreur de lecture sans ouverture', async () => {
  const store = memoryStore();
  const list = createAllowlist(store, 0);
  assert.equal(await list.has('bob'), false);
  assert.deepEqual(await list.add('Bob'), ['bob']);
  assert.equal(await list.has('BOB'), true);
  await assert.rejects(() => list.add('bad login'), /invalide/);
  assert.deepEqual(await list.remove('bob'), []);
  assert.equal(await list.has('bob'), false);

  const broken = createAllowlist({ read: async () => Promise.reject(new Error('down')), write: async () => {} }, 0);
  assert.equal(await broken.has('bob'), false);
});

test('foundryProvider : config Azure sans clé, refuse sans endpoint', () => {
  assert.throws(() => foundryProvider({}), /non configuré/);
  const p = foundryProvider({ FOUNDRY_ENDPOINT: 'https://x.openai.azure.com/' });
  assert.equal(p.type, 'azure');
  assert.equal(p.baseUrl, 'https://x.openai.azure.com');
  assert.equal(p.wireApi, 'responses');
  assert.equal(typeof p.bearerTokenProvider, 'function');
  assert.equal(p.apiKey, undefined);
});

test('authOptions : jeton GitHub ou provider Foundry avec le modèle imposé', () => {
  assert.deepEqual(authOptions('gho_abc'), { gitHubToken: 'gho_abc' });
  const o = authOptions(FOUNDRY_TOKEN, { FOUNDRY_ENDPOINT: 'https://x' });
  assert.equal(o.model, FOUNDRY_DEPLOYMENT);
  assert.equal(o.gitHubToken, undefined);
});

test('listModels : Foundry = un seul palier, sans appel Copilot', async () => {
  const models = await listModels(1, FOUNDRY_TOKEN);
  assert.deepEqual(models.map((m) => m.id), [FOUNDRY_TIER]);
});

test("denied : message adapté au moteur, rien si l'échec n'est pas un refus d'accès", () => {
  assert.match(denied('foundry', 'HTTP 401'), /Foundry/);
  assert.equal(denied('foundry', 'boom'), undefined);
  assert.match(denied('copilot', 'Bad credentials'), /Copilot/);
  assert.equal(denied('copilot', 'boom'), undefined);
});
