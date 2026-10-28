import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addOutputChanges,
  buildTimelineNodes,
  defaultPosition,
  isFinNode,
  linkSceneChanges,
  linkSortie,
  listPaths,
  removeOutputChanges,
  scenesSansEntree,
  switchTypeChanges,
  videoIssues,
} from './timelineGraph.ts';
import type { Scene } from './api.ts';

const scene = (id: string, extra: Partial<Scene> = {}): Scene => ({
  id, titre: id, duree: 5, description: '', animation: 'fade', ...extra,
});

const interactive = (id: string, cibles: string[]): Scene =>
  scene(id, { type: 'interactive', choix: cibles.map((cible, i) => ({ libelle: `C${i}`, cible })) });

test('les scènes sans position sont rangées en grille de 4 colonnes', () => {
  assert.deepEqual(defaultPosition(0), { x: 40, y: 40 });
  assert.deepEqual(defaultPosition(3), { x: 820, y: 40 });
  assert.deepEqual(defaultPosition(4), { x: 40, y: 360 });
});

test('les chemins suivent les choix, s’arrêtent aux fins et signalent les boucles et les choix non reliés', () => {
  const scenes = [
    interactive('a', ['b', 'c']),
    scene('b', { suivant: 'd' }),
    scene('c', { suivant: null }),
    { ...interactive('d', []), choix: [{ libelle: 'Retour', cible: 'a' }, { libelle: 'Vide', cible: null }] },
  ];
  const paths = listPaths({ scenes, sorties: [] });
  assert.deepEqual(
    paths.map((p) => [p.steps.map((s) => s.id).join(' > '), p.end]),
    [
      ['a > b > d > a', 'boucle'],
      ['a > b > d', 'non relié'],
      ['a > c', 'fin'],
    ],
  );
  assert.equal(paths[0].steps[3].choix, 'Retour');
  assert.equal(paths[2].steps[1].choix, 'C1');
  assert.deepEqual(listPaths({ scenes: [], sorties: [] }), []);
});

test('une position enregistrée remplace la position par défaut', () => {
  const [node] = buildTimelineNodes({ scenes: [scene('a', { position: { x: 5, y: 9 } })] });
  assert.deepEqual(node.position, { x: 5, y: 9 });
});

test('une scène classique a une sortie, vers la scène suivante par défaut', () => {
  const nodes = buildTimelineNodes({ scenes: [scene('a'), scene('b')] });
  assert.equal(nodes[0].kind, 'scene');
  assert.equal(nodes[0].kind === 'scene' && nodes[0].interactive, false);
  assert.deepEqual(nodes[0].outputs, [{ key: 'suivant', label: 'Suivant', target: 'b' }]);
  assert.deepEqual(nodes[1].outputs, [{ key: 'suivant', label: 'Suivant', target: null }]);
});

test('une scène classique sans cible et une sortie sont des fins, une scène reliée ou interactive non', () => {
  const nodes = buildTimelineNodes({
    scenes: [scene('a'), scene('b', { suivant: null }), interactive('c', ['x'])],
    sorties: [],
  });
  assert.deepEqual(nodes.map(isFinNode), [false, true, false]);
});

test('suivant null termine l’histoire, une cible explicite est suivie', () => {
  const nodes = buildTimelineNodes({
    scenes: [scene('a', { suivant: null }), scene('b', { suivant: 'c' }), scene('c')],
  });
  assert.equal(nodes[0].outputs[0].target, null);
  assert.equal(nodes[1].outputs[0].target, 'c');
});

test('une scène interactive a une sortie par choix, et les fins sont des nœuds', () => {
  const nodes = buildTimelineNodes({
    scenes: [interactive('a', ['b', 'c', 'c'])],
    sorties: [{ id: 'f1', titre: 'Fin', suivant: 'a' }],
  });
  assert.equal(nodes[0].kind === 'scene' && nodes[0].interactive, true);
  assert.deepEqual(nodes[0].outputs.map((o) => o.target), ['b', 'c', 'c']);
  assert.equal(nodes[1].kind, 'sortie');
  assert.deepEqual(nodes[1].outputs.map((o) => o.target), ['a']);
});

test('ajouter une sortie est borné à 4 choix, sans cible', () => {
  const three = interactive('a', ['b', 'b', 'b']);
  const four = addOutputChanges(three);
  assert.equal(four?.choix?.length, 4);
  assert.equal(four?.choix?.[3].cible, null);
  assert.equal(addOutputChanges(interactive('a', ['b', 'b', 'b', 'b'])), null);
});

test('retirer une sortie est borné à 2 choix', () => {
  assert.equal(removeOutputChanges(interactive('a', ['b', 'c']), 0), null);
  assert.deepEqual(removeOutputChanges(interactive('a', ['b', 'c', 'd']), 1)?.choix?.map((c) => c.cible), ['b', 'd']);
});

test('une scène classique ne gagne pas de sortie', () => {
  assert.equal(addOutputChanges(scene('a')), null);
  assert.equal(removeOutputChanges(scene('a'), 0), null);
});

test('passer en interactive crée deux choix non reliés ; repasser en scène retire le type', () => {
  assert.deepEqual(switchTypeChanges(scene('a'), true), {
    type: 'interactive',
    choix: [{ libelle: 'Choix 1', cible: null }, { libelle: 'Choix 2', cible: null }],
  });
  assert.deepEqual(switchTypeChanges(interactive('a', ['b', 'b']), false), { type: 'scene' });
  assert.equal(switchTypeChanges(scene('a'), false), null);
});

test('relier une sortie de scène interactive change seulement la cible voulue', () => {
  const changes = linkSceneChanges(interactive('a', ['b', 'c']), 'choix-1', 'd');
  assert.deepEqual(changes?.choix?.map((c) => c.cible), ['b', 'd']);
  assert.equal(linkSceneChanges(interactive('a', ['b', 'c']), 'choix-5', 'd'), null);
});

test('retirer le lien d’une sortie interactive la laisse non reliée', () => {
  const changes = linkSceneChanges(interactive('a', ['b', 'c']), 'choix-0', null);
  assert.deepEqual(changes?.choix?.map((c) => c.cible), [null, 'c']);
});

test('relier la sortie d’une scène classique la règle en explicite', () => {
  assert.deepEqual(linkSceneChanges(scene('a'), 'suivant', 'c'), { suivant: 'c' });
  assert.deepEqual(linkSceneChanges(scene('a'), 'suivant', null), { suivant: null });
});

test('la vidéo est prête avec une fin et des maquettes ; sinon elle indique ce qui manque', () => {
  const ok = { scenes: [scene('a', { html: '<p/>', suivant: 'b' }), scene('b', { html: '<p/>', suivant: null })], sorties: [] };
  assert.deepEqual(videoIssues(ok), []);
  assert.deepEqual(videoIssues({ scenes: [], sorties: [] }), ['au moins une scène']);
  assert.deepEqual(
    videoIssues({ scenes: [scene('a', { html: '<p/>', suivant: 'b' }), scene('b', { html: '<p/>', suivant: 'a' })], sorties: [] }),
    ['une fin ou un choix sur chaque boucle', 'une scène de fin'],
  );
  assert.deepEqual(
    videoIssues({ scenes: [scene('a', { suivant: 'b' }), scene('b', { html: '<p/>', suivant: null })], sorties: [] }),
    ['une maquette pour « a »'],
  );
});

test('un choix non relié bloque la vidéo ; une boucle passant par un choix est permise', () => {
  const choixOk = { scenes: [scene('q', { html: '<p/>', type: 'interactive', choix: [{ libelle: 'A', cible: 'f' }, { libelle: 'B', cible: 'f' }] })], sorties: [{ id: 'f', titre: 'Fin' }] };
  const choixVide = { scenes: [scene('q', { html: '<p/>', type: 'interactive', choix: [{ libelle: 'A', cible: null }, { libelle: 'B', cible: 'f' }] })], sorties: [{ id: 'f', titre: 'Fin' }] };
  assert.deepEqual(videoIssues(choixOk), []);
  assert.deepEqual(videoIssues(choixVide), ['tous les choix reliés']);
  const boucle = {
    scenes: [
      scene('a', { html: '<p/>', suivant: 'q' }),
      scene('q', { html: '<p/>', type: 'interactive', choix: [{ libelle: 'Encore', cible: 'a' }, { libelle: 'Fin', cible: 'f' }] }),
    ],
    sorties: [{ id: 'f', titre: 'Fin' }],
  };
  assert.deepEqual(videoIssues(boucle), []);
});

test('une scène sans lien entrant (hors la première) est rouge et bloque la vidéo', () => {
  const orpheline = {
    scenes: [scene('a', { html: '<p/>', suivant: 'f' }), scene('b', { html: '<p/>', suivant: 'f', titre: 'Bénéfices' })],
    sorties: [{ id: 'f', titre: 'Fin' }],
  };
  assert.deepEqual(scenesSansEntree(orpheline), ['b']);
  assert.deepEqual(videoIssues(orpheline), ['un lien entrant pour « Bénéfices »']);
  const liee = {
    scenes: [scene('a', { html: '<p/>', suivant: 'b' }), scene('b', { html: '<p/>', suivant: 'f', titre: 'Bénéfices' })],
    sorties: [{ id: 'f', titre: 'Fin' }],
  };
  assert.deepEqual(scenesSansEntree(liee), []);
  assert.deepEqual(videoIssues(liee), []);
});

test('une sortie est une fin, et une scène qui est une fin sans maquette n’est pas rouge', () => {
  assert.deepEqual(
    videoIssues({ scenes: [scene('a', { html: '<p/>', suivant: 'f' })], sorties: [{ id: 'f', titre: 'Fin' }] }),
    [],
  );
  assert.deepEqual(videoIssues({ scenes: [scene('a', { suivant: null })], sorties: [] }), []);
});

test('relier une fin change seulement cette fin', () => {
  const sorties = [{ id: 'f1', titre: 'A' }, { id: 'f2', titre: 'B', suivant: 'a' }];
  assert.deepEqual(linkSortie(sorties, 'f1', 'b'), [{ id: 'f1', titre: 'A', suivant: 'b' }, sorties[1]]);
  assert.equal(linkSortie(sorties, 'zz', 'b'), null);
});
