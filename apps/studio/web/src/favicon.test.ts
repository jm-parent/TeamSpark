import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const faviconPath = new URL('../public/favicon.svg', import.meta.url);

test('Studio links to its shipped SVG favicon', () => {
  assert.match(indexHtml, /<link\b(?=[^>]*\brel="icon")(?=[^>]*\bhref="\/favicon\.svg")(?=[^>]*\btype="image\/svg\+xml")[^>]*\/>/);
  assert.ok(existsSync(faviconPath), 'favicon.svg must exist in the public directory');
  assert.match(readFileSync(faviconPath, 'utf8'), /<svg\b[^>]*viewBox="0 0 96 96"/);
});
