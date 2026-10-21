import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSessions, defaultTitle, MAX_DRAFTS, RETENTION_MS, SessionError } from './sessions.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(here, '.sessions-test-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const DAY = 86_400_000;
const T0 = Date.parse('2025-01-01T00:00:00Z');
const clock = () => {
  let t = T0;
  return { now: () => t, set: (ms) => (t = ms) };
};

test('un brouillon se sauvegarde, se relit et disparaît quand le script est vide', async () => {
  const c = clock();
  const s = createSessions({ dir: join(dir, 'a'), now: c.now });
  await s.saveDraft('u1', 's1', 'Bonjour le monde');
  assert.equal((await s.getDraft('u1', 's1')).script, 'Bonjour le monde');
  await s.saveDraft('u1', 's1', '   ');
  assert.equal(await s.getDraft('u1', 's1'), undefined);
});

test('au-delà de MAX_DRAFTS brouillons, un nouveau est refusé avec 429 mais une mise à jour passe', async () => {
  const c = clock();
  const s = createSessions({ dir: join(dir, 'cap'), now: c.now });
  for (let i = 0; i < MAX_DRAFTS; i++) await s.saveDraft('u1', `d${i}`, `script ${i}`);
  await assert.rejects(s.saveDraft('u1', 'extra', 'x'), (err) => err instanceof SessionError && err.status === 429);
  await s.saveDraft('u1', 'd0', 'modifié');
  assert.equal((await s.getDraft('u1', 'd0')).script, 'modifié');
});

test('un brouillon non modifié depuis 7 jours est expiré', async () => {
  const c = clock();
  const s = createSessions({ dir: join(dir, 'expiry'), now: c.now });
  await s.saveDraft('u1', 's1', 'ancien');
  c.set(T0 + RETENTION_MS + DAY);
  assert.equal(await s.getDraft('u1', 's1'), undefined);
  assert.deepEqual(await s.list('u1'), []);
});

test("une archive conserve son titre et sa date de création quand elle est réécrite (régénération)", async () => {
  const c = clock();
  const s = createSessions({ dir: join(dir, 'archive'), now: c.now });
  const storyboard = { theme: { nom: 'Mon thème' }, scenes: [] };
  const first = await s.archive('u1', { id: 'j1', status: 'done', script: 'texte', storyboard, createdAt: 'C1', endedAt: 'E1' });
  assert.equal(first.title, 'Mon thème');
  await s.rename('u1', 'j1', 'Mon titre');
  const again = await s.archive('u1', { id: 'j1', status: 'done', script: 'texte', storyboard, createdAt: 'C2', endedAt: 'E2' });
  assert.equal(again.title, 'Mon titre');
  assert.equal(again.createdAt, 'C1');
  assert.equal(again.endedAt, 'E2');
  const read = await s.readArchive('u1', 'j1');
  assert.deepEqual(read.storyboard, storyboard);
});

test('la liste fusionne brouillons et archives, les plus récents d’abord, et isole les comptes', async () => {
  const c = clock();
  const s = createSessions({ dir: join(dir, 'list'), now: c.now });
  await s.archive('u1', { id: 'j1', status: 'done', script: 'a', storyboard: null, createdAt: 'x', endedAt: '2024-12-31T10:00:00.000Z' });
  c.set(T0 + 1000);
  await s.saveDraft('u1', 'd1', 'brouillon récent');
  await s.saveDraft('u2', 'other', 'autre compte');
  const items = await s.list('u1');
  assert.deepEqual(items.map((i) => [i.kind, i.id]), [
    ['draft', 'd1'],
    ['archive', 'j1'],
  ]);
  assert.equal(items[0].script, 'brouillon récent');
  assert.equal(items[1].status, 'done');
});

test('renommer une entrée inconnue renvoie false ; supprimer retire brouillon et archive', async () => {
  const c = clock();
  const s = createSessions({ dir: join(dir, 'rm'), now: c.now });
  assert.equal(await s.rename('u1', 'nope', 'titre'), false);
  await s.saveDraft('u1', 'd1', 'texte');
  assert.equal(await s.rename('u1', 'd1', 'Nouveau'), true);
  assert.equal((await s.list('u1'))[0].title, 'Nouveau');
  await s.archive('u1', { id: 'j1', status: 'error', script: 'b', storyboard: null, createdAt: 'x', endedAt: 'y' });
  await s.remove('u1', 'd1');
  await s.remove('u1', 'j1');
  assert.deepEqual(await s.list('u1'), []);
});

test('un identifiant qui sort du dossier est refusé', async () => {
  const s = createSessions({ dir: join(dir, 'safe'), now: clock().now });
  await assert.rejects(s.saveDraft('u1', '../../evil', 'x'), /Identifiant invalide/);
});

test('defaultTitle prend le nom du thème, sinon la première ligne du script, tronquée', () => {
  assert.equal(defaultTitle({ theme: { nom: 'Été' } }, 'autre'), 'Été');
  assert.equal(defaultTitle(null, '\n  Première ligne\nSeconde'), 'Première ligne');
  assert.equal(defaultTitle(null, 'x'.repeat(100)).length, 60);
  assert.equal(defaultTitle(null, '  '), 'Sans titre');
});
