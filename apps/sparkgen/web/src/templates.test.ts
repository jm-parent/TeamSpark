import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from './templates.ts';

const SCENE_LINE = /^Scène \d+ \((\d+) s\) : .+ — .+\. Animation : .+\.$/;
const INTERACTIVE_LINE = /^Scène \d+ \((\d+) s\) interactive : .+\? Choix : (.+)\. Animation : .+\.$/;

test('chaque modèle a un libellé, une description et des scènes au format attendu, dans les bornes du serveur', () => {
  assert.equal(TEMPLATES.length, 5);
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, 5);
  for (const { label, description, script } of TEMPLATES) {
    assert.ok(label && description);
    const [theme, ...scenes] = script.split('\n');
    assert.match(theme, /^Thème : /);
    assert.ok(scenes.length >= 3 && scenes.length <= 12);
    const total = scenes.reduce((sum, line) => {
      const interactive = INTERACTIVE_LINE.exec(line);
      const match = interactive ?? SCENE_LINE.exec(line);
      assert.ok(match, `Ligne hors format : ${line}`);
      if (interactive) {
        const cibles = interactive[2].split(' ; ').map((c) => /^« .+ » → Scène (\d+)$/.exec(c)?.[1]);
        assert.ok(cibles.length >= 2 && cibles.length <= 4, `Choix hors bornes : ${line}`);
        for (const cible of cibles) assert.ok(cible && Number(cible) <= scenes.length, `Choix sans scène d’arrivée : ${line}`);
      }
      const duree = Number(match[1]);
      assert.ok(duree >= 5 && duree <= 60);
      return sum + duree;
    }, 0);
    assert.ok(total <= 360);
    assert.ok(script.length <= 8000);
  }
});
