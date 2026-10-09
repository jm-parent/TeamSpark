import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readTourAnalysis } from './tour-analysis.mjs';

const MAX_SLIDES = 8;
const MAX_SEQUENCES = 8;
const DECK_TEXT_MAX = 30_000;

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const list = (v, max, len) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, max) : []);

const slideFiles = (dir) => {
  try {
    return readdirSync(join(dir, 'slides')).filter((f) => /^\d{2}\.png$/.test(f)).sort();
  } catch {
    return [];
  }
};
const readOptional = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return '';
  }
};

// Lit analysis.json écrit par l'agent ; la sortie est bornée car elle vient d'un modèle qui a lu du code non fiable.
export function readAnalysis(dir) {
  if (existsSync(join(dir, 'visite.md'))) return readTourAnalysis(dir); // visite guidée : autre schéma
  let raw;
  try {
    raw = JSON.parse(readFileSync(join(dir, 'analysis.json'), 'utf8'));
  } catch {
    throw new Error("L'analyse n'a pas produit de résultat exploitable.");
  }
  const a = {
    description: str(raw.description, 2000),
    audience: str(raw.audience, 1000),
    useCase: str(raw.useCase, 4000),
    features: str(raw.features, 3000),
    navigation: list(raw.navigation, 30, 200),
    screens: list(raw.screens, 30, 300),
    technical: list(raw.technical, 20, 300),
  };
  const files = slideFiles(dir);
  const seen = new Set();
  const slides = (Array.isArray(raw.slides) ? raw.slides : [])
    .flatMap((s) => {
      const n = Number(s?.n);
      const file = `${String(n).padStart(2, '0')}.png`;
      if (!Number.isInteger(n) || !files.includes(file) || seen.has(n)) return [];
      seen.add(n);
      return [{ n, file, caption: str(s.caption, 200), reason: str(s.reason, 300) }];
    })
    .slice(0, MAX_SLIDES);
  const deckText = readOptional(join(dir, 'deck.md')).slice(0, DECK_TEXT_MAX);
  const sequences = (Array.isArray(raw.sequences) ? raw.sequences : [])
    .map((s) => ({ title: str(s?.title, 60), description: str(s?.description, 160) }))
    .filter((s) => s.title || s.description)
    .slice(0, MAX_SEQUENCES);
  const markdown = analysisMarkdown(a) + (deckText ? `\n\n## Texte de la présentation (extrait du PowerPoint)\n\n${deckText}` : '');
  return { ...a, slides, sequences, slideCount: files.length, markdown };
}

const bullets = (items) => items.map((i) => `- ${i}`).join('\n');

// Placé en tête du contexte envoyé à spark-gen.
export function analysisMarkdown(a) {
  return [
    "## Analyse du code (générée par l'IA à partir du dépôt)",
    a.description && `### Description\n\n${a.description}`,
    a.audience && `### Public visé\n\n${a.audience}`,
    a.useCase && `### Cas d'usage\n\n${a.useCase}`,
    a.features && `### Fonctionnalités\n\n${a.features}`,
    a.navigation.length && `### Navigation\n\n${bullets(a.navigation)}`,
    a.screens.length && `### Écrans, dans l'ordre du parcours\n\n${bullets(a.screens)}`,
    a.technical.length && `### Éléments techniques\n\n${bullets(a.technical)}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}
