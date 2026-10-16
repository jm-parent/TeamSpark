import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { EXTRACT_LIMITS, ExtractError, extractDocx, extractPptx } from './extract.mjs';

const zip = (files, options) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), options));
const slide = (text, attrs = '') => `<p:sld ${attrs}><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:sld>`;
const rel = (id, type, target) => `<Relationship Id="${id}" Type="http://x/${type}" Target="${target}"/>`;
const fails = (fn, pattern) => assert.throws(fn, (e) => e instanceof ExtractError && pattern.test(e.message));

const pptx = () =>
  zip({
    'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId id="1" r:id="rId2"/><p:sldId id="2" r:id="rId1"/><p:sldId id="3" r:id="rId3"/></p:sldIdLst></p:presentation>',
    'ppt/_rels/presentation.xml.rels': `<Relationships>${rel('rId1', 'slide', 'slides/slide1.xml')}${rel('rId2', 'slide', '/ppt/slides/slide2.xml')}${rel('rId3', 'slide', 'slides/slide3.xml')}</Relationships>`,
    'ppt/slides/slide1.xml': slide('Deuxième &amp; fin &lt;3 &#233;'),
    'ppt/slides/slide2.xml': slide('Première'),
    'ppt/slides/slide3.xml': slide('Cachée', 'show="0"'),
    'ppt/slides/_rels/slide2.xml.rels': `<Relationships>${rel('rId9', 'notesSlide', '../notesSlides/notesSlide1.xml')}</Relationships>`,
    'ppt/notesSlides/notesSlide1.xml':
      '<p:notes><p:sp><p:nvSpPr><p:nvPr><p:ph type="sldNum"/></p:nvPr></p:nvSpPr><a:p><a:r><a:t>7</a:t></a:r></a:p></p:sp>' +
      '<p:sp><p:nvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><a:p><a:r><a:t>Dire bonjour</a:t></a:r></a:p></p:sp></p:notes>',
  });

test('extractPptx : ordre de presentation.xml, texte et notes de l’orateur', () => {
  const { slides } = extractPptx(pptx());
  assert.deepEqual(slides, [
    { n: 1, text: 'Première', notes: 'Dire bonjour' },
    { n: 2, text: 'Deuxième & fin <3 é', notes: '' },
  ]);
});

test('extractPptx : slide masquée ignorée, numérotation sur les slides visibles', () => {
  const { slides } = extractPptx(pptx());
  assert.equal(slides.length, 2);
  assert.ok(!slides.some((s) => s.text.includes('Cachée')));
});

test('extractPptx : plafonné à 40 slides visibles', () => {
  const sldIds = Array.from({ length: 41 }, (_, i) => `<p:sldId id="${i + 1}" r:id="rId${i + 1}"/>`).join('');
  const rels = Array.from({ length: 41 }, (_, i) => rel(`rId${i + 1}`, 'slide', `slides/slide${i + 1}.xml`)).join('');
  const files = { 'ppt/presentation.xml': `<p:presentation><p:sldIdLst>${sldIds}</p:sldIdLst></p:presentation>`, 'ppt/_rels/presentation.xml.rels': `<Relationships>${rels}</Relationships>` };
  for (let i = 1; i <= 41; i++) files[`ppt/slides/slide${i}.xml`] = slide(`S${i}`);
  const { slides } = extractPptx(zip(files));
  assert.equal(slides.length, EXTRACT_LIMITS.slides);
  assert.equal(slides.at(-1).text, 'S40');
});

test('extractDocx : paragraphes, entités XML décodées une seule fois, paragraphes vides ignorés', () => {
  const body =
    '<w:body><w:p w:rsidR="1"/><w:p><w:pPr><w:pStyle w:val="Titre"/></w:pPr><w:r><w:t>Caf&#xE9; &lt;b&gt;</w:t></w:r></w:p>' +
    '<w:p><w:r><w:t xml:space="preserve">&amp;lt; &quot;x&quot; &apos;y&apos;</w:t></w:r><w:r><w:t>!</w:t></w:r></w:p><w:p/></w:body>';
  const { paragraphs } = extractDocx(zip({ 'word/document.xml': `<w:document>${body}</w:document>` }));
  assert.deepEqual(paragraphs, ['Café <b>', '&lt; "x" \'y\'!']);
});

test('rejet : fichier non ZIP', () => {
  fails(() => extractPptx(Buffer.from('%PDF-1.4 pas un zip')), /PowerPoint/);
  fails(() => extractDocx(Buffer.from('%PDF-1.4 pas un zip')), /Word/);
  fails(() => extractDocx(Buffer.alloc(0)), /Word/);
});

test('rejet : ZIP sans word/document.xml', () => {
  fails(() => extractDocx(zip({ 'word/styles.xml': '<w:styles/>' })), /Word/);
});

test('rejet : ZIP sans ppt/presentation.xml', () => {
  fails(() => extractPptx(zip({ 'ppt/slides/slide1.xml': slide('x') })), /PowerPoint/);
});

test('rejet : plus de 500 entrées', () => {
  const many = Object.fromEntries(Array.from({ length: EXTRACT_LIMITS.entries + 1 }, (_, i) => [`word/media/i${i}.png`, 'x']));
  fails(() => extractDocx(zip({ ...many, 'word/document.xml': '<w:document/>' })), /500 fichiers/);
});

test('rejet : contenu décompressé au-delà de 50 Mo', () => {
  const big = new Uint8Array(EXTRACT_LIMITS.unzipped + 1);
  fails(() => extractDocx(Buffer.from(zipSync({ 'word/media/big.bin': big, 'word/document.xml': strToU8('<w:document/>') }, { level: 1 }))), /50 Mo/);
});

test('rejet : XML de plus de 10 Mo', () => {
  const xml = `<w:document><w:p><w:r><w:t>${'x'.repeat(EXTRACT_LIMITS.xmlBytes)}</w:t></w:r></w:p></w:document>`;
  fails(() => extractDocx(Buffer.from(zipSync({ 'word/document.xml': strToU8(xml) }, { level: 1 }))), /10 Mo/);
});
