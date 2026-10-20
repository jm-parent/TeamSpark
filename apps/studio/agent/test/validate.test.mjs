import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpError, httpUrl, parseOrigins, validateRun } from '../src/validate.mjs';

const token = 'a'.repeat(43);
const valid = () => ({
  tests: [{ name: 'parcours.ts', content: 'test("x", async () => {});' }],
  baseUrl: 'http://localhost:4555/',
  tourId: 'tour_1',
  token,
});

test('accepte une demande valide', () => {
  const out = validateRun(valid());
  assert.equal(out.tests.length, 1);
  assert.equal(out.baseUrl, 'http://localhost:4555/');
});

test('refuse un nom de fichier non .ts ou dangereux', () => {
  for (const name of ['../evil.ts', 'a.js', 'a b.ts', '.hidden.ts']) {
    const body = valid();
    body.tests[0].name = name;
    assert.throws(() => validateRun(body), HttpError, name);
  }
});

test('refuse les noms en double et les contenus vides', () => {
  const dup = valid();
  dup.tests.push({ name: 'parcours.ts', content: 'x' });
  assert.throws(() => validateRun(dup), /en double/);
  const empty = valid();
  empty.tests[0].content = '   ';
  assert.throws(() => validateRun(empty), /vide/);
});

test('refuse un jeton mal formé et un identifiant de parcours invalide', () => {
  const badToken = valid();
  badToken.token = 'court';
  assert.throws(() => validateRun(badToken), /Jeton/);
  const badId = valid();
  badId.tourId = '../x';
  assert.throws(() => validateRun(badId), /Identifiant/);
});

test('n’accepte que des URL http(s)', () => {
  assert.throws(() => httpUrl('file:///etc/passwd'), HttpError);
  assert.throws(() => httpUrl('pas une url'), HttpError);
  assert.equal(httpUrl('https://exemple.fr/a'), 'https://exemple.fr/a');
});

test('parseOrigins normalise la liste', () => {
  assert.deepEqual([...parseOrigins('http://localhost:5173/, https://studio.exemple.fr')], [
    'http://localhost:5173',
    'https://studio.exemple.fr',
  ]);
});
