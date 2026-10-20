import { STORYBOARD_LIMITS } from './storyboard.mjs';

// Défense en profondeur : la vraie barrière est l'iframe `sandbox=""` + CSP côté front. Ici on retire
// ce qui n'a rien à faire dans une maquette (scripts, ressources externes, formulaires, enveloppe du document).
const DANGEROUS_TAGS = 'script|iframe|object|embed|noscript|template|title';
const STRIPPED_TAGS = 'script|iframe|object|embed|noscript|template|link|meta|base|form|input|button|frame|frameset|applet|html|head|body|title';
const REPLACERS = [
  [new RegExp(`<(${DANGEROUS_TAGS})\\b[\\s\\S]*?<\\/\\1\\s*>`, 'gi'), ''],
  [new RegExp(`<\\/?(${STRIPPED_TAGS})\\b[^>]*>`, 'gi'), ''],
  [/<!doctype[^>]*>/gi, ''],
  [/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ''],
  [/\s(?:xlink:)?(?:href|src|action|formaction)\s*=\s*(?:"(?!#|data:image\/)[^"]*"|'(?!#|data:image\/)[^']*'|(?!["'#]|data:image\/)[^\s>]+)/gi, ''],
  [/@import[^;{]*;?/gi, ''],
  [/url\(\s*(['"]?)(?!\s*(?:data:image\/|#))[^)]*\)/gi, 'none'],
  [/javascript\s*:/gi, ''],
];

// Retire jusqu'à stabilité : `<scr<script>ipt>` ne doit pas se reconstituer après un passage.
function strip(html) {
  let out = html;
  for (let i = 0; i < 5; i++) {
    const next = REPLACERS.reduce((text, [re, by]) => text.replace(re, by), out);
    if (next === out) return out;
    out = next;
  }
  return out;
}

export function sanitizeHtml(reply) {
  let html = String(reply ?? '').trim();
  const fenced = html.match(/```(?:html)?\s*([\s\S]*?)```/);
  if (fenced) html = fenced[1];
  html = strip(html).trim();
  if (html === '') throw new Error('Maquette vide.');
  if (html.length > STORYBOARD_LIMITS.htmlMax) throw new Error('Maquette trop volumineuse.');
  return html;
}
