import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { writeZip } from './zip.mjs';

// Relit l'archive par son répertoire central : nom, contenu et CRC de chaque entrée.
function lireZip(octets) {
  const fin = octets.length - 22;
  assert.equal(octets.readUInt32LE(fin), 0x06054b50);
  const nombre = octets.readUInt16LE(fin + 10);
  let pos = octets.readUInt32LE(fin + 16);
  const entrees = [];
  for (let i = 0; i < nombre; i++) {
    assert.equal(octets.readUInt32LE(pos), 0x02014b50);
    const taille = octets.readUInt32LE(pos + 20);
    const longueur = octets.readUInt16LE(pos + 28);
    const nom = octets.toString('utf8', pos + 46, pos + 46 + longueur);
    const local = octets.readUInt32LE(pos + 42);
    const debut = local + 30 + octets.readUInt16LE(local + 26);
    const contenu = octets.subarray(debut, debut + taille);
    entrees.push({ nom, contenu: contenu.toString(), crcOk: crc32(contenu) === octets.readUInt32LE(pos + 16) });
    pos += 46 + longueur;
  }
  return entrees;
}

test('le ZIP contient chaque fichier intact, avec un CRC valide', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-zip-'));
  try {
    writeFileSync(join(dir, 'a.webp'), 'image animée');
    writeFileSync(join(dir, 'b.mp4'), 'vidéo');
    const sortie = join(dir, 'paquet.zip');
    await writeZip(sortie, [
      { name: 'x.webp', path: join(dir, 'a.webp') },
      { name: 'y.mp4', path: join(dir, 'b.mp4') },
    ]);
    const entrees = lireZip(readFileSync(sortie));
    assert.deepEqual(entrees.map((e) => [e.nom, e.contenu, e.crcOk]), [
      ['x.webp', 'image animée', true],
      ['y.mp4', 'vidéo', true],
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
