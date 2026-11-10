import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderSegmentAgent } from './interactive-agent.mjs';
import { BRAG_MP4, BRAG_OUTPUT, bragPrompt } from './brag.mjs';
import { RAEA_MP4, RAEA_OUTPUT, raeaPrompt } from './raea.mjs';
import { choiceZonesBrief } from './hyperframes.mjs';

const scenes = [{ id: 'q', titre: 'Question', duree: 2 }];
const zoneOui = { x: 10, y: 40, w: 20, h: 15 };
const zoneNon = { x: 60, y: 40, w: 20, h: 15 };
const choix = [{ libelle: 'Oui', zone: zoneOui }, { libelle: 'Non', zone: zoneNon }];
const noMeasure = async () => {
  throw new Error('la détection ne doit pas tourner');
};

test('un segment Brag à zones connues est monté, copié et son dossier de travail supprimé', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-seg-'));
  try {
    const workDir = join(dir, 'work');
    const output = join(dir, 'segment-1.mp4');
    const calls = [];
    const result = await renderSegmentAgent({
      engine: 'brag',
      scenes,
      theme: null,
      output,
      workDir,
      choix,
      skillPath: join(dir, 'skills', 'brag'),
      measure: noMeasure,
      ask: async (prompt, step) => {
        calls.push({ prompt, step });
        const produced = join(workDir, BRAG_OUTPUT);
        mkdirSync(produced, { recursive: true });
        writeFileSync(join(produced, BRAG_MP4), 'mp4');
        return 'ok';
      },
    });
    assert.deepEqual(result.zones, [zoneOui, zoneNon]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].step, 'interactive-brag');
    assert.match(calls[0].prompt, /SKILL\.md/);
    assert.match(calls[0].prompt, /« Oui » : x 10 %/);
    assert.equal(readFileSync(output, 'utf8'), 'mp4');
    assert.equal(existsSync(workDir), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un segment Raea n’embarque pas de skill et produit son MP4 dans son dossier', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-seg-'));
  try {
    const workDir = join(dir, 'work');
    const output = join(dir, 'segment-1.mp4');
    const calls = [];
    await renderSegmentAgent({
      engine: 'raea',
      scenes,
      theme: null,
      output,
      workDir,
      choix,
      skillPath: '/ne/doit/pas/servir',
      measure: noMeasure,
      ask: async (prompt, step) => {
        calls.push({ prompt, step });
        mkdirSync(join(workDir, RAEA_OUTPUT), { recursive: true });
        writeFileSync(join(workDir, RAEA_OUTPUT, RAEA_MP4), 'raea');
        return 'ok';
      },
    });
    assert.equal(calls[0].step, 'interactive-raea');
    assert.doesNotMatch(calls[0].prompt, /ne\/doit\/pas|ne\\doit\\pas/);
    assert.equal(readFileSync(output, 'utf8'), 'raea');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('une zone absente est détectée avant l’appel à l’agent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-seg-'));
  try {
    const labels = [];
    let asked = 0;
    const result = await renderSegmentAgent({
      engine: 'brag',
      scenes,
      theme: null,
      output: join(dir, 'segment-1.mp4'),
      workDir: join(dir, 'work'),
      choix: [{ libelle: 'Oui', zone: null }, { libelle: 'Non', zone: zoneNon }],
      skillPath: join(dir, 'skills', 'brag'),
      measure: async ({ labels: l }) => {
        labels.push(l);
        return [zoneOui, zoneNon];
      },
      ask: async () => {
        asked += 1;
        mkdirSync(join(dir, 'work', BRAG_OUTPUT), { recursive: true });
        writeFileSync(join(dir, 'work', BRAG_OUTPUT, BRAG_MP4), 'mp4');
        return 'ok';
      },
    });
    assert.deepEqual(labels, [['Oui', 'Non']]);
    assert.deepEqual(result.zones, [zoneOui, zoneNon]);
    assert.equal(asked, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('une zone introuvable ne lance pas l’agent et le signale au retour', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-seg-'));
  try {
    let asked = 0;
    const result = await renderSegmentAgent({
      engine: 'raea',
      scenes,
      theme: null,
      output: join(dir, 'segment-1.mp4'),
      workDir: join(dir, 'work'),
      choix: [{ libelle: 'Oui', zone: zoneOui }, { libelle: 'Non', zone: null }],
      measure: async () => [zoneOui, null],
      ask: async () => {
        asked += 1;
        return 'ok';
      },
    });
    assert.equal(asked, 0);
    assert.deepEqual(result.zones, [zoneOui, null]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sans MP4 produit, le segment échoue avec la réponse de l’agent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sparkgen-seg-'));
  try {
    await assert.rejects(
      renderSegmentAgent({
        engine: 'brag',
        scenes,
        theme: null,
        output: join(dir, 'segment-1.mp4'),
        workDir: join(dir, 'work'),
        choix,
        skillPath: join(dir, 'skills', 'brag'),
        measure: noMeasure,
        ask: async () => 'Erreur : skill introuvable',
      }),
      /n’a pas produit de vidéo.*skill introuvable/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('les prompts Brag et Raea n’ajoutent le bloc des choix que si des zones sont fournies', () => {
  const base = { jobDir: join(tmpdir(), 'job'), scenes, theme: null, skillPath: join(tmpdir(), 'skills', 'brag') };
  assert.equal(choiceZonesBrief(undefined), null);
  assert.equal(choiceZonesBrief([]), null);
  assert.doesNotMatch(bragPrompt(base), /Choix interactifs/);
  assert.doesNotMatch(raeaPrompt({ ...base, skillPath: undefined }), /Choix interactifs/);
  assert.match(bragPrompt({ ...base, zones: choix }), /Choix interactifs/);
  assert.match(raeaPrompt({ ...base, skillPath: undefined, zones: choix }), /« Non » : x 60 %, y 40 %, largeur 20 %, hauteur 15 %/);
});
