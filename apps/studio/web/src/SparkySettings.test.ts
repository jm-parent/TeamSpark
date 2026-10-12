import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

test('un sélecteur d’accessoire rend une seule option sélectionnée dans un groupe radio', async () => {
  const vite = await createServer({
    configFile: fileURLToPath(new URL('../../vite.config.ts', import.meta.url)),
    server: { middlewareMode: true },
    appType: 'custom',
  });
  try {
    const { AccessoryPicker } = await vite.ssrLoadModule('/src/SparkySettings.tsx');
    assert.equal(typeof AccessoryPicker, 'function');
    const html = renderToStaticMarkup(createElement(AccessoryPicker, {
      legend: 'Chapeau',
      name: 'sparky-hat',
      items: [{ id: 'none', label: 'Aucun' }, { id: 'cap', label: 'Casquette' }, { id: 'wizard', label: 'Magicien' }],
      value: 'wizard',
      icons: { none: '⊘', cap: '🧢', wizard: '🧙' },
      onChange: () => {},
    }));
    const radios = [...html.matchAll(/<input\b[^>]*type="radio"[^>]*>/g)].map(([tag]) => tag);

    assert.equal(radios.length, 3);
    assert.ok(radios.every((tag) => tag.includes('name="sparky-hat"')));
    assert.ok(radios.some((tag) => tag.includes('value="wizard"') && tag.includes('checked=""')));
    assert.match(html, /<legend>Chapeau<\/legend>/);
    assert.doesNotMatch(html, /<select\b/);
  } finally {
    await vite.close();
  }
});
