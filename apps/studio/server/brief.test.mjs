import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseBrief, writeWorkspace } from './brief.mjs';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
const base = { title: 'Mon outil', description: 'Une description', useCase: 'Je clique, ça marche' };

test('champs obligatoires et durée par défaut', () => {
  assert.equal(parseBrief(base, [], undefined).brief.duration, 40);
  assert.equal(parseBrief(base, [], undefined).brief.imageUsage, 50);
  assert.throws(() => parseBrief({ ...base, title: ' ' }, [], undefined), /titre/);
  assert.throws(() => parseBrief({ ...base, duration: '20' }, [], undefined), /durée/);
  assert.throws(() => parseBrief({ ...base, duration: '39' }, [], undefined), /durée/);
  assert.throws(() => parseBrief({ ...base, duration: '121' }, [], undefined), /durée/);
  assert.throws(() => parseBrief({ ...base, link: 'ftp://x' }, [], undefined), /http/);
});

test('usage des images : valeur entière de 0 à 100', () => {
  assert.equal(parseBrief({ ...base, imageUsage: '0' }, [], undefined).brief.imageUsage, 0);
  assert.equal(parseBrief({ ...base, imageUsage: '100' }, [], undefined).brief.imageUsage, 100);
  for (const imageUsage of ['-1', '101', '50.5', 'abc']) {
    assert.throws(() => parseBrief({ ...base, imageUsage }, [], undefined), /images|imageUsage/i);
  }
});

test('ton facultatif, nettoyé et limité à 500 caractères', () => {
  assert.equal(parseBrief(base, [], undefined).brief.tone, '');
  assert.equal(parseBrief({ ...base, tone: '  ambiance cinématique  ' }, [], undefined).brief.tone, 'ambiance cinématique');
  assert.equal(parseBrief({ ...base, tone: 'x'.repeat(501) }, [], undefined).brief.tone.length, 500);
});

test('contenu souhaité facultatif, nettoyé et limité à 1000 caractères', () => {
  assert.equal(parseBrief(base, [], undefined).brief.focus, '');
  assert.equal(parseBrief({ ...base, focus: '  montrer le tableau de bord  ' }, [], undefined).brief.focus, 'montrer le tableau de bord');
  assert.equal(parseBrief({ ...base, focus: 'x'.repeat(4001) }, [], undefined).brief.focus.length, 4000);
  assert.equal(parseBrief(base, [], undefined).brief.language, 'fr');
  assert.equal(parseBrief({ ...base, language: 'en' }, [], undefined).brief.language, 'en');
  assert.throws(() => parseBrief({ ...base, language: 'de' }, [], undefined), /Langue/);
  assert.equal(parseBrief(base, Array.from({ length: 40 }, () => ({ buf: PNG })), undefined).screens.length, 40);
  assert.throws(() => parseBrief(base, Array.from({ length: 41 }, () => ({ buf: PNG })), undefined), /40 captures/);
});

test('statut facultatif, nettoyé et limité à 40 caractères', () => {
  assert.equal(parseBrief(base, [], undefined).brief.status, '');
  assert.equal(parseBrief({ ...base, status: '  Recherche de dev ' }, [], undefined).brief.status, 'Recherche de dev');
  assert.equal(parseBrief({ ...base, status: 'x'.repeat(41) }, [], undefined).brief.status.length, 40);
});

test('fichiers : le contenu prime sur le type déclaré', () => {
  assert.throws(() => parseBrief(base, [{ buf: Buffer.from('<html>') }], undefined), /Capture 1/);
  assert.throws(() => parseBrief({ ...base, logoMode: 'upload' }, [], undefined), /Logo|logo/);
  assert.equal(parseBrief(base, [{ buf: PNG }], undefined).screens[0].ext, 'png');
});

test('workspace : README, captures, logo et brief.json', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-'));
  const parsed = parseBrief(
    { ...base, team: 'Ada Lovelace, Alan Turing', logoMode: 'upload', tone: 'cinematic', focus: 'finir sur le résultat', imageUsage: '75' },
    [{ buf: PNG, caption: 'Accueil' }],
    { buf: PNG },
  );
  const saved = writeWorkspace(dir, parsed);
  assert.deepEqual(saved.shots, [{ file: '01.png', caption: 'Accueil' }]);
  assert.equal(saved.logo, 'logo.png');
  assert.ok(existsSync(join(dir, 'docs/screenshots/01.png')));
  assert.ok(existsSync(join(dir, 'assets/logo.png')));
  const readme = readFileSync(join(dir, 'README.md'), 'utf8');
  assert.match(readme, /^# Mon outil\n\n> Une description/);
  assert.match(readme, /!\[Accueil\]\(docs\/screenshots\/01\.png\)/);
  const studioBrief = JSON.parse(readFileSync(join(dir, 'studio-brief.json'), 'utf8'));
  assert.deepEqual(studioBrief.team, ['Ada Lovelace', 'Alan Turing']);
  assert.equal(studioBrief.tone, 'cinematic');
  assert.equal(studioBrief.focus, 'finir sur le résultat');
  assert.equal(studioBrief.imageUsage, 75);
});
