import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeHtml } from './sanitize.mjs';

const OK = '<style>.a{animation:m 2s infinite}@keyframes m{to{opacity:0}}</style><div class="a" style="background:url(data:image/png;base64,AA==)">Bonjour</div>';

test('une maquette CSS saine est conservée telle quelle', () => {
  assert.equal(sanitizeHtml(OK), OK);
});

test('le bloc Markdown et l’enveloppe du document sont retirés', () => {
  const html = sanitizeHtml('```html\n<!DOCTYPE html><html><head><title>t</title></head><body><p>Salut</p></body></html>\n```');
  assert.equal(html, '<p>Salut</p>');
});

test('scripts, gestionnaires, ressources externes et javascript: sont retirés', () => {
  const dirty = [
    '<script>alert(1)</script>',
    '<iframe src="https://x.test"></iframe>',
    '<link rel="stylesheet" href="https://x.test/a.css">',
    '<img src="https://x.test/a.png" onerror="alert(1)" alt="a">',
    '<a href="javascript:alert(1)">x</a>',
    '<div style="background:url(https://x.test/a.png)">y</div>',
    '<style>@import url(https://x.test/a.css);.a{color:red}</style>',
  ].join('');
  const html = sanitizeHtml(dirty);
  for (const bad of ['script', 'iframe', '<link', 'onerror', 'https://', 'javascript', '@import'])
    assert.ok(!html.includes(bad), `« ${bad} » devrait avoir disparu : ${html}`);
  assert.match(html, /color:red/);
});

test('une balise reconstituée par le retrait est retirée aussi', () => {
  assert.ok(!/script/i.test(sanitizeHtml('<scr<script></script>ipt>alert(1)</scr<script></script>ipt><p>a</p>')));
});

test('une maquette vide ou trop grosse est refusée', () => {
  assert.throws(() => sanitizeHtml('<script>x</script>'), /vide/);
  assert.throws(() => sanitizeHtml('<p>' + 'x'.repeat(30_000) + '</p>'), /volumineuse/);
});
