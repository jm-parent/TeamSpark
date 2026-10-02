import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const list = (v, max, len) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, max) : []);

// Lit analysis.json écrit par l'agent ; la sortie est bornée car elle vient d'un modèle qui a lu du code non fiable.
export function readAnalysis(dir) {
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
  return { ...a, markdown: analysisMarkdown(a) };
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
