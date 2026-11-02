import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, countScenes } from './templates.ts';

const SCENE_LINE = /^Scène \d+ \((\d+) s\) : .+ — .+\. Animation : .+\.$/;

test('countScenes compte les lignes de scène, sans compter le thème', () => {
  assert.equal(countScenes('Thème : sombre\nScène 1 (5 s) : A — b. Animation : c.\nScène 2 (5 s) : D — e. Animation : f.'), 2);
  assert.equal(countScenes(''), 0);
});

test('chaque modèle a un libellé, une description et des scènes au format attendu, dans les bornes du serveur', () => {
  assert.equal(TEMPLATES.length, 4);
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, 4);
  for (const { label, description, script } of TEMPLATES) {
    assert.ok(label && description);
    const [theme, ...scenes] = script.split('\n');
    assert.match(theme, /^Thème : /);
    assert.ok(scenes.length >= 3 && scenes.length <= 12);
    const total = scenes.reduce((sum, line) => {
      const match = SCENE_LINE.exec(line);
      assert.ok(match, `Ligne hors format : ${line}`);
      const duree = Number(match[1]);
      assert.ok(duree >= 5 && duree <= 60);
      return sum + duree;
    }, 0);
    assert.ok(total <= 360);
    assert.ok(script.length <= 8000);
  }
});
