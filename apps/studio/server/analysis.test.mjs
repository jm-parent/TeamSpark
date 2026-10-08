import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { zipSync, strToU8 } from 'fflate';
import { readAnalysis } from './analysis.mjs';
import { downloadRepo, extractCode } from './repo.mjs';

const tmp = () => mkdtempSync(join(tmpdir(), 'studio-an-'));
const zip = (files) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v]))));

test('extractCode : retire le préfixe GitHub, filtre le bruit, bloque le zip-slip', () => {
  const dest = tmp();
  const n = extractCode(
    zip({
      'o-r-abc/src/app.ts': 'export {}',
      'o-r-abc/node_modules/x/index.js': 'x',
      'o-r-abc/logo.png': 'png',
      'o-r-abc/bin.dat': new Uint8Array([1, 0, 2]),
      'o-r-abc/../../evil.txt': 'pwn',
    }),
    dest,
  );
  assert.equal(n, 1);
  assert.equal(readFileSync(join(dest, 'src/app.ts'), 'utf8'), 'export {}');
  assert.ok(!existsSync(join(dest, 'node_modules')) && !existsSync(join(dest, '..', 'evil.txt')));
  assert.throws(() => extractCode(zip({ 'a/logo.png': 'x' }), tmp()), /exploitable/);
});

test('downloadRepo : une page de connexion HTML est un accès refusé', async () => {
  const f = async () => new Response('<html>', { status: 203, headers: { 'content-type': 'text/html' } });
  await assert.rejects(downloadRepo('https://dev.azure.com/o/p/_git/r', '', tmp(), f), /PAT/);
  const ok = async () => new Response(zip({ 'o-r-1/README.md': '# r' }), { headers: { 'content-type': 'application/zip' } });
  assert.deepEqual(await downloadRepo('https://github.com/o/r', '', tmp(), ok), { name: 'r', files: 1 });
});

test('readAnalysis : borne et normalise la sortie du modèle', () => {
  const dir = tmp();
  writeFileSync(join(dir, 'analysis.json'), JSON.stringify({ useCase: '1. Ouvrir', navigation: ['Accueil — liste', '', 5], screens: 'pas une liste', features: 'x'.repeat(9000) }));
  const a = readAnalysis(dir);
  assert.deepEqual(a.navigation, ['Accueil — liste', '5']);
  assert.deepEqual(a.screens, []);
  assert.equal(a.features.length, 3000);
  assert.match(a.markdown, /### Navigation\n\n- Accueil — liste/);
  assert.throws(() => readAnalysis(tmp()), /exploitable/);
});

test('readAnalysis : slides proposées bornées aux fichiers rendus, texte du deck ajouté', () => {
  const dir = tmp();
  mkdirSync(join(dir, 'slides'));
  for (const f of ['01.png', '02.png', '03.png']) writeFileSync(join(dir, 'slides', f), 'x');
  writeFileSync(join(dir, 'deck.md'), '## Slide 1\n\nBonjour\n');
  writeFileSync(
    join(dir, 'analysis.json'),
    JSON.stringify({
      useCase: '1. Ouvrir',
      slides: [{ n: 3, caption: 'Résultats', reason: 'chiffres' }, { n: 3, caption: 'doublon' }, { n: 9, caption: 'inexistante' }, { n: 'x' }, { n: 1, caption: 'c'.repeat(500) }],
    }),
  );
  const a = readAnalysis(dir);
  assert.equal(a.slideCount, 3);
  assert.deepEqual(a.slides.map((s) => [s.n, s.file]), [[3, '03.png'], [1, '01.png']]);
  assert.equal(a.slides[1].caption.length, 200);
  assert.match(a.markdown, /Texte de la présentation[\s\S]*## Slide 1\n\nBonjour/);

  const plain = tmp();
  writeFileSync(join(plain, 'analysis.json'), JSON.stringify({ sequences: [{ title: 'Accroche', description: 'd'.repeat(500) }, {}, 'x', ...Array(10).fill({ title: 't' })] }));
  const seq = readAnalysis(plain).sequences;
  assert.equal(seq.length, 8);
  assert.deepEqual([seq[0].title, seq[0].description.length], ['Accroche', 160]);
  writeFileSync(join(plain, 'analysis.json'), '{}');
  assert.deepEqual([readAnalysis(plain).slides, readAnalysis(plain).slideCount], [[], 0]);
});
