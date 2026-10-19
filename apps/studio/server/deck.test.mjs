import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { DECK_LIMITS, DeckError, deckMarkdown, extractDeck, prepareDeck, splitPages } from './deck.mjs';

const zip = (files) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));
const slide = (text, attrs = '') => `<p:sld ${attrs}><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:sld>`;
const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://x/${type}" Target="${target}"/>`;

// slide2.xml est affichée en premier : l'ordre vient de presentation.xml, pas des noms de fichiers.
const deck = () =>
  zip({
    '[Content_Types].xml': '<Types/>',
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="1" r:id="rId2"/><p:sldId id="2" r:id="rId1"/><p:sldId id="3" r:id="rId3"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': `<Relationships>${rel('rId1', 'slide', 'slides/slide1.xml')}${rel('rId2', 'slide', '/ppt/slides/slide2.xml')}${rel('rId3', 'slide', 'slides/slide3.xml')}</Relationships>`,
    'ppt/slides/slide1.xml': slide('Deuxième &amp; fin'),
    'ppt/slides/slide2.xml': slide('Première'),
    'ppt/slides/slide3.xml': slide('Cachée', 'show="0"'),
    'ppt/slides/_rels/slide2.xml.rels': `<Relationships>${rel('rId9', 'notesSlide', '../notesSlides/notesSlide1.xml')}</Relationships>`,
    'ppt/notesSlides/notesSlide1.xml':
      '<p:notes><p:sp><p:nvSpPr><p:nvPr><p:ph type="sldNum"/></p:nvPr></p:nvSpPr><a:p><a:r><a:t>7</a:t></a:r></a:p></p:sp>' +
      '<p:sp><p:nvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><a:p><a:r><a:t>Dire bonjour</a:t></a:r></a:p></p:sp></p:notes>',
  });

test('extractDeck : ordre de présentation.xml, slides masquées ignorées, notes de l’orateur', () => {
  const { slides } = extractDeck(deck());
  assert.deepEqual(slides, [
    { n: 1, text: 'Première', notes: 'Dire bonjour' },
    { n: 2, text: 'Deuxième & fin', notes: '' },
  ]);
});

test('extractDeck : refuse ce qui n’est pas un document pris en charge', () => {
  assert.throws(() => extractDeck(Buffer.from('ceci n’est pas un document')), /pas un document pris en charge/);
  assert.throws(() => extractDeck(zip({ 'a.txt': 'x' })), /pas un document pris en charge/);
  assert.throws(
    () => extractDeck(zip({ '[Content_Types].xml': '<Types/>', 'ppt/presentation.xml': '<p:presentation/>', 'ppt/_rels/presentation.xml.rels': '<Relationships/>' })),
    /slide/i,
  );
  assert.throws(() => extractDeck(Buffer.alloc(DECK_LIMITS.bytes + 1, 0x50)), /volumineux/);
});

test('extractDeck : détecte le format dans les octets, pas dans le nom', () => {
  assert.deepEqual(extractDeck(Buffer.from('%PDF-1.7\n' + 'x'.repeat(20)), 'rapport.txt'), { format: 'pdf', ext: 'pdf' });
  assert.deepEqual(extractDeck(zip({ '[Content_Types].xml': '<Types/>', 'word/document.xml': '<w:document/>' }), 'cv.pptx'), { format: 'docx', ext: 'docx' });
  const ole = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)]);
  assert.deepEqual(extractDeck(ole, 'vieux.ppt'), { format: 'legacy', ext: 'ppt' });
  assert.deepEqual(extractDeck(ole, 'vieux.doc'), { format: 'legacy', ext: 'doc' });
});

test('extractDeck : plafonne le nombre d’entrées du zip', () => {
  const many = Object.fromEntries(Array.from({ length: DECK_LIMITS.entries + 1 }, (_, i) => [`ppt/media/i${i}.png`, 'x']));
  assert.throws(() => extractDeck(zip({ ...many, '[Content_Types].xml': '<Types/>', 'ppt/presentation.xml': '<p:presentation/>' })), /trop volumineux/);
});

test('deckMarkdown : une section par slide, notes incluses', () => {
  const md = deckMarkdown([
    { n: 1, text: 'Titre', notes: 'Dire bonjour' },
    { n: 2, text: '', notes: '' },
  ]);
  assert.match(md, /## Slide 1\n\nTitre\n\nNotes de l'orateur : Dire bonjour/);
  assert.match(md, /## Slide 2\n\n\(aucun texte\)/);
  assert.match(deckMarkdown([{ n: 1, text: 'Contrat', notes: '' }], 'Page'), /## Page 1\n\nContrat/);
});

test('splitPages : une entrée par page, sans la fin de fichier de pdftotext', () => {
  assert.deepEqual(splitPages('Intro\nligne\f\fSuite\f'), ['Intro\nligne', '', 'Suite']);
  assert.deepEqual(splitPages('\f'), ['']);
});

test('prepareDeck : PDF sans pdftotext → erreur explicite, aucune analyse partielle', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-deck-'));
  mkdirSync(join(dir, 'deck'));
  writeFileSync(join(dir, 'deck', 'deck.pdf'), '%PDF-1.4\n');
  process.env.PDFTOTEXT_BIN = join(dir, 'introuvable');
  try {
    await assert.rejects(prepareDeck(dir, { format: 'pdf', ext: 'pdf' }), DeckError);
    assert.ok(!existsSync(join(dir, 'deck.md')));
  } finally {
    delete process.env.PDFTOTEXT_BIN;
  }
});

// Nécessite LibreOffice et poppler : STUDIO_TEST_PPTX=chemin\vers\deck.pptx npm test -w apps/studio
test('prepareDeck : deck.md et slides/NN.png', { skip: !process.env.STUDIO_TEST_PPTX }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-deck-'));
  mkdirSync(join(dir, 'deck'));
  copyFileSync(process.env.STUDIO_TEST_PPTX, join(dir, 'deck', 'deck.pptx'));
  const { slideCount } = await prepareDeck(dir, extractDeck(readFileSync(process.env.STUDIO_TEST_PPTX)));
  assert.ok(slideCount >= 1);
  assert.ok(existsSync(join(dir, 'slides', '01.png')));
  assert.match(readFileSync(join(dir, 'deck.md'), 'utf8'), /## Slide 1/);
});

// Nécessite LibreOffice et poppler : STUDIO_TEST_DOC=chemin\vers\fichier.docx|pdf npm test -w apps/studio
test('prepareDeck : Word ou PDF → deck.md par page et slides/NN.png', { skip: !process.env.STUDIO_TEST_DOC }, async () => {
  const name = process.env.STUDIO_TEST_DOC;
  const dir = mkdtempSync(join(tmpdir(), 'studio-deck-'));
  const deckInfo = extractDeck(readFileSync(name), name);
  mkdirSync(join(dir, 'deck'));
  copyFileSync(name, join(dir, 'deck', `deck.${deckInfo.ext}`));
  const { slideCount } = await prepareDeck(dir, deckInfo);
  assert.ok(slideCount >= 1);
  assert.match(readFileSync(join(dir, 'deck.md'), 'utf8'), /## Page 1/);
});

test('prepareDeck : binaire absent → analyse sans aperçus, avec avertissement', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-deck-'));
  mkdirSync(join(dir, 'deck'));
  process.env.SOFFICE_BIN = join(dir, 'introuvable');
  try {
    const res = await prepareDeck(dir, { format: 'pptx', ext: 'pptx', slides: [{ n: 1, text: 'x', notes: '' }] });
    assert.equal(res.slideCount, 0);
    assert.match(res.warning, /indisponibles/);
    assert.ok(existsSync(join(dir, 'deck.md')) && !existsSync(join(dir, 'slides')));
  } finally {
    delete process.env.SOFFICE_BIN;
  }
});
