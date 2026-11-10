import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { planStory, manifestFor, playerHtml, renderInteractive, zipStore, INTERACTIVE_MANIFEST, INTERACTIVE_ZIP, interactiveDir, interactiveZipPath } from './interactive.mjs';

const s = (id, extra = {}) => ({ id, titre: id, duree: 2, ...extra });

test('chaque moteur interactif a son dossier et son zip ; HyperFrames reste à la racine du job', () => {
  assert.equal(interactiveDir('/job', 'hyperframes'), '/job');
  assert.equal(interactiveZipPath('/job', 'hyperframes'), join('/job', INTERACTIVE_ZIP));
  assert.equal(interactiveDir('/job', 'brag'), join('/job', 'interactive-brag'));
  assert.equal(interactiveZipPath('/job', 'raea'), join('/job', 'interactive-raea', INTERACTIVE_ZIP));
});

test('une scène interactive découpe la suite en segments par choix', () => {
  const plan = planStory({
    scenes: [
      s('a'),
      s('q', { type: 'interactive', choix: [{ libelle: 'A', cible: 'a1' }, { libelle: 'B', cible: 'b1' }] }),
      s('a1'),
      s('a2', { suivant: null }),
      s('b1'),
    ],
    sorties: [],
  });
  const m = manifestFor(plan);
  assert.equal(m.segments.length, 3);
  assert.deepEqual(plan.segments[0].scenes.map((x) => x.id), ['a', 'q']);
  assert.deepEqual(m.segments[0].choix, [
    { libelle: 'A', cible: { segment: 1 } },
    { libelle: 'B', cible: { segment: 2 } },
  ]);
  assert.deepEqual(plan.segments[1].scenes.map((x) => x.id), ['a1', 'a2']);
  assert.deepEqual(m.segments[1].suite, { fin: null });
  assert.equal(m.segments[2].file, 'segment-3.mp4');
});

test('une sortie vers une scène existante rejoint ce segment ; une sortie sans suite termine', () => {
  const plan = planStory({
    scenes: [s('a'), s('b', { suivant: 'fin1' }), s('c')],
    sorties: [{ id: 'fin1', titre: 'Merci' }],
  });
  assert.deepEqual(plan.segments[0].suite, { fin: 'Merci' });
});

test('une boucle sans choix ni fin est refusée', () => {
  assert.throws(
    () => planStory({ scenes: [s('a', { suivant: 'b' }), s('b', { suivant: 'a' })], sorties: [] }),
    /Boucle/,
  );
});

test('zip stocké : en-têtes et entrées valides', () => {
  const zip = zipStore([{ name: 'index.html', data: Buffer.from('hello') }]);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  assert.equal(zip.subarray(zip.length - 22, zip.length - 18).readUInt32LE(0), 0x06054b50);
});

test('une sortie de choix non reliée bloque la génération de la vidéo', () => {
  assert.throws(
    () =>
      planStory({
        scenes: [s('q', { type: 'interactive', choix: [{ libelle: 'A', cible: null }, { libelle: 'B', cible: null }] })],
        sorties: [],
      }),
    /non relié/,
  );
});

test('le lecteur intègre un manifeste JSON valide, sans balise ouvrante dans les libellés', () => {
  const plan = planStory({
    scenes: [
      s('q', { type: 'interactive', choix: [{ libelle: 'A <b>', cible: 'a' }, { libelle: 'B', cible: 'b' }] }),
      s('a', { suivant: null }),
      s('b', { suivant: null }),
    ],
    sorties: [],
  });
  const html = playerHtml(manifestFor(plan));
  const json = html.match(/<script type="application\/json" id="story">([\s\S]*?)<\/script>/)[1];
  const manifest = JSON.parse(json);
  assert.equal(manifest.segments[0].choix[0].libelle, 'A <b>');
  assert.deepEqual(manifest.segments[0].choix.map((c) => c.cible), [{ segment: 1 }, { segment: 2 }]);
});

test('les zones mesurées sur la vidéo sont reprises dans le manifeste', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-interactive-'));
  try {
    const plan = planStory({
      scenes: [
        s('q', { type: 'interactive', choix: [{ libelle: 'Oui', cible: 'a' }, { libelle: 'Non', cible: 'b' }] }),
        s('a', { suivant: null }),
        s('b', { suivant: null }),
      ],
      sorties: [],
    });
    const zones = [{ x: 10, y: 40, w: 20, h: 15 }, { x: 60, y: 40, w: 20, h: 15 }];
    const labels = [];
    await renderInteractive({
      jobDir: dir,
      plan,
      readFile: () => Buffer.alloc(0),
      render: async ({ labels: l }) => {
        if (l?.length) labels.push(l);
        return { zones };
      },
    });
    assert.deepEqual(labels, [['Oui', 'Non']]);
    const manifest = manifestFor(plan);
    assert.deepEqual(manifest.segments[0].choix.map((c) => c.zone), zones);
    assert.match(playerHtml(manifest), /classList\.toggle\('zoned', zoned\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('les zones déjà enregistrées ne sont pas re-détectées', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-interactive-'));
  try {
    const zones = [{ x: 10, y: 40, w: 20, h: 15 }, { x: 60, y: 40, w: 20, h: 15 }];
    const plan = planStory({
      scenes: [
        s('q', { type: 'interactive', choix: [{ libelle: 'Oui', cible: 'a', zone: zones[0] }, { libelle: 'Non', cible: 'b', zone: zones[1] }] }),
        s('a', { suivant: null }),
        s('b', { suivant: null }),
      ],
      sorties: [],
    });
    const labels = [];
    await renderInteractive({
      jobDir: dir,
      plan,
      readFile: () => Buffer.alloc(0),
      render: async (args) => {
        labels.push(args.labels);
        return { zones: [] };
      },
    });
    assert.deepEqual(labels, plan.segments.map(() => null));
    assert.deepEqual(manifestFor(plan).segments[0].choix.map((c) => c.zone), zones);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('la progression annonce le titre de la séquence avant son rendu', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-interactive-'));
  try {
    const plan = planStory({
      scenes: [
        s('q', { type: 'interactive', choix: [{ libelle: 'Oui', cible: 'a' }, { libelle: 'Non', cible: 'b' }] }),
        s('a', { suivant: null }),
        s('b', { suivant: null }),
      ],
      sorties: [],
    });
    const progress = [];
    await renderInteractive({
      jobDir: dir,
      plan,
      readFile: () => Buffer.alloc(0),
      onProgress: (p) => progress.push(p),
      render: async () => ({ zones: [{ x: 10, y: 40, w: 20, h: 15 }, { x: 60, y: 40, w: 20, h: 15 }] }),
    });
    const { segmentStartedAt, ...first } = progress[0];
    assert.deepEqual(first, { segment: 0, segments: plan.segments.length, label: 'q' });
    assert.ok(!Number.isNaN(Date.parse(segmentStartedAt)));
    assert.deepEqual(progress.at(-1), { segment: plan.segments.length, segments: plan.segments.length });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('chaque segment rendu émet sa durée, dans l’ordre', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-interactive-'));
  try {
    const plan = planStory({
      scenes: [
        s('q', { type: 'interactive', choix: [{ libelle: 'Oui', cible: 'a' }, { libelle: 'Non', cible: 'b' }] }),
        s('a', { suivant: null }),
        s('b', { suivant: null }),
      ],
      sorties: [],
    });
    const events = [];
    await renderInteractive({
      jobDir: dir,
      plan,
      readFile: () => Buffer.alloc(0),
      emit: (e) => events.push(e),
      render: async () => ({ zones: [{ x: 10, y: 40, w: 20, h: 15 }, { x: 60, y: 40, w: 20, h: 15 }] }),
    });
    const timings = events.filter((e) => e.type === 'timing');
    assert.deepEqual(timings.map((t) => t.step), plan.segments.map((_, k) => `segment-${k + 1}`));
    assert.ok(timings.every((t) => Number.isInteger(t.durationMs) && t.durationMs >= 0));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un choix sans zone repérée fait échouer la génération interactive', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-interactive-'));
  try {
    const plan = planStory({
      scenes: [
        s('q', { type: 'interactive', choix: [{ libelle: 'Oui', cible: 'a' }, { libelle: 'Non', cible: 'b' }] }),
        s('a', { suivant: null }),
        s('b', { suivant: null }),
      ],
      sorties: [],
    });
    await assert.rejects(
      renderInteractive({
        jobDir: dir,
        plan,
        readFile: () => Buffer.alloc(0),
        render: async () => ({ zones: [{ x: 10, y: 40, w: 20, h: 15 }, null] }),
      }),
      /« Non »/,
    );
    assert.equal(existsSync(join(dir, INTERACTIVE_MANIFEST)), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

