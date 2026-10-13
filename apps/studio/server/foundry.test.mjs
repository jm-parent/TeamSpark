import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOUNDRY_MODEL, FOUNDRY_TOKEN, authOptions, foundryAllowed, foundryProvider } from './foundry.mjs';
import { listModels } from './models.mjs';
import { denied } from './runner.mjs';

test('foundryAllowed : désactivé sans endpoint, liste blanche insensible à la casse', () => {
  assert.equal(foundryAllowed('bob', {}), false);
  assert.equal(foundryAllowed('bob', { FOUNDRY_ENDPOINT: 'https://x' }), true);
  assert.equal(foundryAllowed('Bob', { FOUNDRY_ENDPOINT: 'https://x', FOUNDRY_ALLOWED_LOGINS: ' alice, bob ' }), true);
  assert.equal(foundryAllowed('eve', { FOUNDRY_ENDPOINT: 'https://x', FOUNDRY_ALLOWED_LOGINS: 'alice,bob' }), false);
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
  assert.equal(o.model, FOUNDRY_MODEL);
  assert.equal(o.gitHubToken, undefined);
});

test('listModels : Foundry = un seul palier, sans appel Copilot', async () => {
  const models = await listModels(1, FOUNDRY_TOKEN);
  assert.deepEqual(models.map((m) => m.id), [FOUNDRY_MODEL]);
});

test("denied : message adapté au moteur, rien si l'échec n'est pas un refus d'accès", () => {
  assert.match(denied('foundry', 'HTTP 401'), /Foundry/);
  assert.equal(denied('foundry', 'boom'), undefined);
  assert.match(denied('copilot', 'Bad credentials'), /Copilot/);
  assert.equal(denied('copilot', 'boom'), undefined);
});
