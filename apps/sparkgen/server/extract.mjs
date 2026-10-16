import { posix } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

export const EXTRACT_LIMITS = { entries: 500, unzipped: 50_000_000, xmlBytes: 10_000_000, slides: 40 };

export class ExtractError extends Error {
  name = 'ExtractError';
}

const NOT_PPTX = 'Ce fichier n’est pas une présentation PowerPoint (.pptx) valide.';
const NOT_DOCX = 'Ce fichier n’est pas un document Word (.docx) valide.';
const TOO_MANY_ENTRIES = 'Archive invalide : plus de 500 fichiers internes.';
const TOO_LARGE_UNZIPPED = 'Archive invalide : contenu décompressé de plus de 50 Mo.';
const TOO_LARGE_XML = 'Fichier XML trop volumineux : plus de 10 Mo.';
const PPTX_PARTS = /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/(_rels\/)?slide\d+\.xml(\.rels)?|notesSlides\/notesSlide\d+\.xml)$/;

// Le zip est une entrée non fiable : signature, nombre d'entrées et taille décompressée sont plafonnés avant de lire quoi que ce soit.
function readParts(buf, { wanted, required, notFound }) {
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b || buf[2] !== 0x03 || buf[3] !== 0x04) throw new ExtractError(notFound);
  let entries = 0;
  let total = 0;
  let files;
  try {
    files = unzipSync(buf, {
      filter: (f) => {
        if (++entries > EXTRACT_LIMITS.entries) throw new ExtractError(TOO_MANY_ENTRIES);
        if ((total += f.originalSize) > EXTRACT_LIMITS.unzipped) throw new ExtractError(TOO_LARGE_UNZIPPED);
        if (!wanted(f.name)) return false;
        if (f.originalSize > EXTRACT_LIMITS.xmlBytes) throw new ExtractError(TOO_LARGE_XML);
        return true;
      },
    });
  } catch (e) {
    throw e instanceof ExtractError ? e : new ExtractError(notFound);
  }
  const kept = Object.values(files);
  if (kept.some((v) => v.length > EXTRACT_LIMITS.xmlBytes)) throw new ExtractError(TOO_LARGE_XML);
  if (kept.reduce((sum, v) => sum + v.length, 0) > EXTRACT_LIMITS.unzipped) throw new ExtractError(TOO_LARGE_UNZIPPED);
  if (files[required] === undefined) throw new ExtractError(notFound);
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strFromU8(v)]));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()];
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });

// `<w:p/>` (vide, auto-fermé) n'est pas un début de paragraphe : sinon il avalerait le suivant.
const paragraphsOf = (xml, prefix) => {
  const para = new RegExp(`<${prefix}:p(?:\\s[^>]*?)?(?<!/)>([\\s\\S]*?)</${prefix}:p>`, 'g');
  const text = new RegExp(`<${prefix}:t(?:\\s[^>]*)?>([^<]*)</${prefix}:t>`, 'g');
  return [...xml.matchAll(para)]
    .map((p) => decode([...p[1].matchAll(text)].map((t) => t[1]).join('')).trim())
    .filter(Boolean);
};

const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
const rels = (xml = '') =>
  [...xml.matchAll(/<Relationship\b[^>]*>/g)].map((m) => ({ id: attr(m[0], 'Id'), type: attr(m[0], 'Type') ?? '', target: attr(m[0], 'Target') ?? '' }));
const resolvePart = (fromDir, target) => (target.startsWith('/') ? target.slice(1) : posix.normalize(posix.join(fromDir, target)));

// Dans une page de notes, seul le corps (type="body") porte le texte de l'orateur.
const notesOf = (xml) =>
  paragraphsOf(
    [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((m) => m[0]).filter((sp) => /<p:ph[^>]*type="body"/.test(sp)).join(''),
    'a',
  ).join('\n');

export function extractPptx(buf) {
  const parts = readParts(buf, { wanted: (name) => PPTX_PARTS.test(name), required: 'ppt/presentation.xml', notFound: NOT_PPTX });
  const slideRels = new Map(rels(parts['ppt/_rels/presentation.xml.rels']).map((r) => [r.id, r.target]));
  const order = [...parts['ppt/presentation.xml'].matchAll(/<p:sldId\b[^>]*>/g)].map((m) => slideRels.get(attr(m[0], 'r:id'))).filter(Boolean);

  const slides = [];
  for (const target of order) {
    const path = resolvePart('ppt', target);
    const body = parts[path];
    if (body === undefined || /<p:sld\b[^>]*\bshow="0"/.test(body)) continue;
    const noteRel = rels(parts[`${posix.dirname(path)}/_rels/${posix.basename(path)}.rels`]).find((r) => r.type.endsWith('/notesSlide'));
    const notes = noteRel ? notesOf(parts[resolvePart(posix.dirname(path), noteRel.target)] ?? '') : '';
    slides.push({ n: slides.length + 1, text: paragraphsOf(body, 'a').join('\n'), notes });
    if (slides.length === EXTRACT_LIMITS.slides) break;
  }
  if (!slides.length) throw new ExtractError('Aucune slide visible dans cette présentation.');
  return { slides };
}

export function extractDocx(buf) {
  const parts = readParts(buf, { wanted: (name) => name === 'word/document.xml', required: 'word/document.xml', notFound: NOT_DOCX });
  return { paragraphs: paragraphsOf(parts['word/document.xml'], 'w') };
}
