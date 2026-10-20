import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { DRAFT_IDLE_MS, DRAFT_MAX_MS, MAX_DRAFTS, DraftError, createDrafts } from './drafts.mjs';
import { fsStore } from './history.mjs';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
const setup = () => {
  let t = Date.now();
  const store = fsStore(mkdtempSync(join(tmpdir(), 'drafts-')));
  return { store, drafts: createDrafts(store, { now: () => t }), advance: (ms) => (t += ms) };
};
const state = { draft: { kind: 'tech', reached: ['repo'] }, shots: [] };
const name = (n) => `s-${String(n).padStart(16, '0')}`;

test('sauvegarde, lecture et fichiers du brouillon', async () => {
  const { drafts } = setup();
  await drafts.save(42, 'd1', { state, title: 'Mon outil', flow: 'tech', step: 'repo' });
  await drafts.putFile(42, 'd1', name(1), PNG);

  const got = await drafts.get(42, 'd1');
  assert.deepEqual(got.state, state);
  assert.deepEqual(got.files, [name(1)]);
  assert.equal((await drafts.getFile(42, 'd1', name(1))).type, 'image/png');

  const [item] = await drafts.list(42);
  assert.deepEqual([item.id, item.status, item.flow, item.step, item.title], ['d1', 'draft', 'tech', 'repo', 'Mon outil']);

  await drafts.removeFile(42, 'd1', name(1));
  assert.deepEqual((await drafts.get(42, 'd1')).files, []);
});

test('renommage : titre et champ du formulaire changés, expiration inchangée', async () => {
  const { drafts, advance } = setup();
  await drafts.save(42, 'd2', { state, title: 'Ancien', flow: 'tech', step: 'repo' });
  advance(1000);
  assert.equal(await drafts.rename(42, 'd2', 'Nouveau'), true);
  assert.equal((await drafts.list(42))[0].title, 'Nouveau');
  assert.equal((await drafts.get(42, 'd2')).state.draft.fields.title, 'Nouveau');
  assert.equal(await drafts.rename(7, 'd2', 'Intrus'), false);
  assert.equal(await drafts.rename(42, 'absent', 'x'), false);
});

test('isolation entre comptes, validation des noms et des fichiers', async () => {
  const { drafts } = setup();
  await drafts.save(42, 'd1', { state });
  assert.equal(await drafts.get(7, 'd1'), undefined);
  assert.equal(await drafts.getFile(7, 'd1', name(1)), undefined);
  await assert.rejects(drafts.putFile(42, 'd1', '../x', PNG), DraftError);
  await assert.rejects(drafts.putFile(42, 'd1', name(2), Buffer.from('pas une image')), /PNG, JPG/);
  await assert.rejects(drafts.putFile(42, 'd1', 'logo-0000000000000001', Buffer.from('<html>'), { logo: true }), /Logo/);
  await assert.rejects(drafts.get(42, '../d1'));
  await assert.rejects(drafts.save(42, 'd2', { state: 'x' }), DraftError);
});

test('expiration : 7 jours sans modification, 30 jours au plus', async () => {
  const { drafts, advance } = setup();
  await drafts.save(42, 'd1', { state });
  advance(DRAFT_IDLE_MS - 1000);
  await drafts.save(42, 'd1', { state }); // une modification repousse l'échéance
  advance(DRAFT_IDLE_MS - 1000);
  assert.ok(await drafts.get(42, 'd1'));
  advance(2000);
  assert.equal(await drafts.get(42, 'd1'), undefined);

  const b = setup();
  await b.drafts.save(42, 'old', { state });
  for (let i = 0; i < 5; i++) (b.advance(DRAFT_MAX_MS / 5 - 1000), await b.drafts.save(42, 'old', { state }).catch(() => {}));
  b.advance(10_000);
  await assert.rejects(b.drafts.save(42, 'old', { state }), (e) => e.status === 410);
});

test('plafond de brouillons par compte, suppression et purge', async () => {
  const { store, drafts, advance } = setup();
  for (let i = 0; i < MAX_DRAFTS; i++) await drafts.save(42, `d${i}`, { state });
  await assert.rejects(drafts.save(42, 'de-trop', { state }), (e) => e.status === 429);
  await drafts.save(42, 'd0', { state }); // un brouillon existant reste modifiable
  await drafts.remove(42, 'd1');
  assert.equal((await drafts.list(42)).length, MAX_DRAFTS - 1);

  advance(DRAFT_IDLE_MS + 60_000);
  await drafts.purge();
  assert.deepEqual(await store.list('drafts/'), []);
});
