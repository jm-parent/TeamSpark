import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';

export const DECK_LIMITS = { bytes: 30_000_000, entries: 3000, unzipped: 300_000_000, xmlBytes: 5_000_000, slides: 40, convertMs: 120_000 };

export class DeckError extends Error {
  name = 'DeckError';
  constructor(message, detail) {
    super(message);
    this.detail = detail;
  }
}

export const DECK_STEPS = [
  { id: 'convert', label: 'Conversion du PowerPoint' },
  { id: 'analyse', label: 'Analyse de la présentation' },
];

const NOT_PPTX = 'Ce fichier n’est pas une présentation PowerPoint (.pptx).';
const WANTED = /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/(_rels\/)?slide\d+\.xml(\.rels)?|notesSlides\/notesSlide\d+\.xml)$/;

// Ne décompresse que les XML utiles ; le zip est une entrée non fiable : entrées et taille déclarée sont plafonnées.
function readXml(buf) {
  if (buf.length > DECK_LIMITS.bytes) throw new DeckError('Présentation trop volumineuse (30 Mo max).');
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) throw new DeckError(NOT_PPTX);
  let entries = 0;
  let total = 0;
  const names = new Set();
  let files;
  try {
    files = unzipSync(new Uint8Array(buf), {
      filter: (f) => {
        if (++entries > DECK_LIMITS.entries || (total += f.originalSize) > DECK_LIMITS.unzipped) throw new DeckError('Présentation invalide ou trop volumineuse.');
        names.add(f.name);
        return WANTED.test(f.name) && f.originalSize <= DECK_LIMITS.xmlBytes;
      },
    });
  } catch (e) {
    throw e instanceof DeckError ? e : new DeckError(NOT_PPTX);
  }
  if (!names.has('[Content_Types].xml') || !names.has('ppt/presentation.xml')) throw new DeckError(NOT_PPTX);
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strFromU8(v)]));
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()];
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });

const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
const rels = (xml = '') =>
  [...xml.matchAll(/<Relationship\b[^>]*>/g)].map((m) => ({ id: attr(m[0], 'Id'), type: attr(m[0], 'Type') ?? '', target: attr(m[0], 'Target') ?? '' }));
const resolve = (fromDir, target) => (target.startsWith('/') ? target.slice(1) : posix.normalize(posix.join(fromDir, target)));

const textOf = (xml) =>
  [...xml.matchAll(/<a:p[ >][\s\S]*?<\/a:p>/g)]
    .map((p) => decode([...p[0].matchAll(/<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>/g)].map((t) => t[1]).join('')).trim())
    .filter(Boolean)
    .join('\n');

// Dans une page de notes, seul le corps (type="body") porte le texte de l'orateur.
const notesOf = (xml) =>
  textOf([...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((m) => m[0]).filter((sp) => /<p:ph[^>]*type="body"/.test(sp)).join(''));

export function extractDeck(buf) {
  const xml = readXml(buf);
  const slideRels = new Map(rels(xml['ppt/_rels/presentation.xml.rels']).map((r) => [r.id, r.target]));
  const order = [...(xml['ppt/presentation.xml'] ?? '').matchAll(/<p:sldId\b[^>]*>/g)].map((m) => slideRels.get(attr(m[0], 'r:id'))).filter(Boolean);

  const slides = [];
  for (const target of order) {
    const path = resolve('ppt', target);
    const body = xml[path];
    if (body === undefined || /<p:sld\b[^>]*\bshow="0"/.test(body)) continue; // LibreOffice n'exporte pas les slides masquées
    const noteRel = rels(xml[`${posix.dirname(path)}/_rels/${posix.basename(path)}.rels`]).find((r) => r.type.endsWith('/notesSlide'));
    const notes = noteRel ? notesOf(xml[resolve(posix.dirname(path), noteRel.target)] ?? '') : '';
    slides.push({ n: slides.length + 1, text: textOf(body), notes });
    if (slides.length === DECK_LIMITS.slides) break;
  }
  if (!slides.length) throw new DeckError('Aucune slide visible dans cette présentation.');
  return { slides };
}

export const deckMarkdown = (slides) =>
  slides
    .map((s) => [`## Slide ${s.n}`, s.text || '(aucun texte)', s.notes && `Notes de l'orateur : ${s.notes}`].filter(Boolean).join('\n\n'))
    .join('\n\n') + '\n';

// Environnement minimal : les secrets du serveur (SESSION_SECRET, GITHUB_CLIENT_SECRET…) ne vont pas aux outils de conversion.
const run = (cmd, args, { env, timeout }) =>
  new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
    let head = '';
    let tail = '';
    child.stderr.on('data', (d) => {
      if (head.length < 1500) head += d;
      tail = (tail + d).slice(-500);
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new DeckError('La conversion de la présentation a pris trop de temps.'));
    }, timeout);
    child.on('error', () => (clearTimeout(timer), reject(new DeckError('Conversion indisponible sur ce serveur.'))));
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) return resolvePromise();
      const stderr = head.length < 1500 ? head : `${head.slice(0, 1500)}\n[…]\n${tail}`;
      const detail = `${cmd} a échoué (code ${code}, signal ${signal}) : ${stderr.trim() || 'aucune sortie d’erreur'}`;
      console.error(`[deck] ${detail}`);
      reject(new DeckError('Conversion de la présentation impossible.', detail));
    });
  });

async function convertDeck(dir) {
  const pdfDir = join(dir, 'pdf');
  const slidesDir = join(dir, 'slides');
  mkdirSync(pdfDir, { recursive: true });
  mkdirSync(slidesDir, { recursive: true });
  const home = mkdtempSync(join(tmpdir(), 'studio-lo-'));
  try {
    await run(
      process.env.SOFFICE_BIN ?? 'soffice',
      ['--headless', '--norestore', `-env:UserInstallation=${pathToFileURL(join(home, 'profile')).href}`, '--convert-to', 'pdf', '--outdir', pdfDir, join(dir, 'deck', 'deck.pptx')],
      { env: { HOME: home }, timeout: DECK_LIMITS.convertMs },
    );
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
  await run(
    process.env.PDFTOPPM_BIN ?? 'pdftoppm',
    ['-png', '-scale-to-x', '1280', '-scale-to-y', '-1', '-f', '1', '-l', String(DECK_LIMITS.slides), join(pdfDir, 'deck.pdf'), join(slidesDir, 'p')],
    { env: {}, timeout: 60_000 },
  );
  // pdftoppm numérote sans padding fixe (p-1.png ou p-01.png) : on normalise en NN.png.
  const pages = readdirSync(slidesDir)
    .filter((f) => /^p-\d+\.png$/.test(f))
    .sort((a, b) => parseInt(a.slice(2)) - parseInt(b.slice(2)));
  if (!pages.length) throw new DeckError('Aucune slide n’a pu être rendue.');
  pages.forEach((f, i) => renameSync(join(slidesDir, f), join(slidesDir, `${String(i + 1).padStart(2, '0')}.png`)));
  return pages.length;
}

// Les aperçus sont un bonus : si le rendu échoue (la cause est déjà loguée), l'analyse continue sur le texte et les notes.
export async function prepareDeck(dir, deck) {
  try {
    writeFileSync(join(dir, 'deck.md'), deckMarkdown(deck.slides));
  } catch {
    throw new DeckError('Préparation de la présentation impossible.');
  }
  try {
    return { slideCount: await convertDeck(dir) };
  } catch (e) {
    if (!(e instanceof DeckError)) console.error('[deck]', e);
    rmSync(join(dir, 'slides'), { recursive: true, force: true });
    return { slideCount: 0, warning: 'Aperçus des slides indisponibles : analyse du texte et des notes seulement.' };
  }
}
