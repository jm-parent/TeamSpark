import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildVisit } from '../../server/tour.mjs';
import { fakeJournal } from './tourSimulator.ts';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);

test('fakeJournal : accepté par la validation serveur et rendu en visite.md', () => {
  const { tour, markdown } = buildVisit(fakeJournal('https://app.example.com/accueil?x=1'), { 's04.png': PNG, 's09.png': PNG });
  assert.equal(tour.target, 'https://app.example.com/');
  assert.equal(tour.events.length, 9);
  assert.equal(tour.shots.length, 2);
  assert.match(markdown, /1\. Connexion — https:\/\/app\.example\.com\/login/);
});