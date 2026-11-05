import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fitSource, MAX_SOURCE_SIDE } from './source.mjs';

const dimensions = (file) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file])
  .toString().trim().split('x').map(Number);

test('une image plus grande que 2560 px est ramenée à 2560 px, rapport conservé', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-source-'));
  try {
    const image = join(dir, 'a.png');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=6000x3000', '-frames:v', '1', image]);
    assert.equal(await fitSource(image), true);
    assert.deepEqual(dimensions(image), [MAX_SOURCE_SIDE, 1280]);
    assert.deepEqual(readdirSync(dir), ['a.png'], 'aucun fichier temporaire ne reste');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('une image déjà à la bonne taille n’est pas modifiée', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-source-'));
  try {
    const image = join(dir, 'petite.png');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=green:s=100x50', '-frames:v', '1', image]);
    const avant = readFileSync(image);
    assert.equal(await fitSource(image), false);
    assert.deepEqual(dimensions(image), [100, 50]);
    assert.deepEqual(readFileSync(image), avant);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un fichier qui n’est pas une image est rejeté', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-source-'));
  try {
    const fichier = join(dir, 'texte.png');
    writeFileSync(fichier, 'pas une image');
    await assert.rejects(fitSource(fichier), { message: 'Image illisible.' });
    assert.deepEqual(readdirSync(dir), ['texte.png']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un ffprobe absent remonte comme erreur serveur (ENOENT), pas comme image illisible', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-source-'));
  try {
    const fichier = join(dir, 'texte.png');
    writeFileSync(fichier, 'pas une image');
    await assert.rejects(fitSource(fichier, { ffprobe: join(dir, 'absent') }), { code: 'ENOENT' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
