import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLIENT_IDS, FLOWS, idsForJob } from '../../server/achievements.mjs';
import { ACHIEVEMENTS, unseen } from './achievementsStore.ts';
import { GLASSES, HATS, sanitizePrefs, setUnlocked } from './sparkyStore.ts';

test('chaque succès déclarable par le navigateur ou gagné par une génération existe dans le catalogue', () => {
  const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
  assert.equal(ids.size, ACHIEVEMENTS.length);
  const fromJobs = FLOWS.flatMap((flow) => idsForJob({ kind: 'video', status: 'done', flow, brief: { model: 'claude-opus-5.5' }, input: { shots: [] } }));
  for (const id of [...CLIENT_IDS, ...fromJobs]) assert.ok(ids.has(id), id);
});

test('chaque accessoire verrouillé a son succès, et inversement', () => {
  const locked = [...HATS.map((a) => ['hat', a]), ...GLASSES.map((a) => ['glasses', a])].filter(([, a]) => 'lock' in a);
  for (const [slot, a] of locked) {
    const ach = ACHIEVEMENTS.find((x) => x.id === a.lock);
    assert.deepEqual(ach?.reward, { slot, id: a.id });
  }
  assert.equal(ACHIEVEMENTS.filter((a) => a.reward).length, locked.length);
});

test('un accessoire verrouillé retombe sur « aucun » tant que son succès manque', () => {
  assert.equal(sanitizePrefs({ hat: 'dollar' }).hat, 'dollar'); // liste des succès pas encore connue
  setUnlocked(new Set(['hat-tech']));
  assert.equal(sanitizePrefs({ hat: 'dollar', glasses: 'pirate' }).hat, 'none');
  assert.equal(sanitizePrefs({ hat: 'dollar', glasses: 'pirate' }).glasses, 'none');
  assert.equal(sanitizePrefs({ hat: 'hardhat' }).hat, 'hardhat');
  assert.equal(sanitizePrefs({ hat: 'cap' }).hat, 'cap');
  setUnlocked(new Set(['hat-dollar']));
  assert.equal(sanitizePrefs({ hat: 'dollar' }).hat, 'dollar');
});

test('seuls les succès pas encore annoncés sont retenus pour une annonce', () => {
  assert.deepEqual(unseen({ a: 1, b: 2, c: 3 }, new Set(['b'])), ['a', 'c']);
});
