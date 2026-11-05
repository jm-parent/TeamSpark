import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runQa, QA_TEXT } from './qa.mjs';

function makeJob(withProject) {
  const dir = mkdtempSync(join(tmpdir(), 'wake-qa-'));
  mkdirSync(join(dir, 'out'));
  if (withProject) {
    mkdirSync(join(dir, 'nuit-alive', 'src', 'frames'), { recursive: true });
    writeFileSync(join(dir, 'nuit-alive', 'nuit.encode.json'), '{}');
  }
  return dir;
}

test('qa.py reçoit le dossier frames, src, encode et écrit sa sortie dans out/', async () => {
  const dir = makeJob(true);
  try {
    let seen;
    const run = async (args) => {
      seen = args;
      writeFileSync(join(dir, 'out', 'qa.json'), JSON.stringify([{ level: 'FAIL', item: 'loop seam', msg: 'x' }]));
      return { code: 1, output: 'FAIL loop seam\n' };
    };
    const result = await runQa({ jobDir: dir, skillDir: '/skill', sourcePath: '/job/source.png', run });
    assert.deepEqual(result, { ran: true, code: 1, fails: 1 });
    assert.ok(seen.includes(join('/skill', 'scripts', 'qa.py')));
    assert.ok(seen.includes(join(dir, 'nuit-alive', 'src', 'frames')));
    assert.equal(seen[seen.indexOf('--src') + 1], join(dir, 'nuit-alive', 'src'));
    assert.equal(seen[seen.indexOf('--encode') + 1], join(dir, 'nuit-alive', 'nuit.encode.json'));
    assert.equal(seen[seen.indexOf('--source') + 1], '/job/source.png');
    assert.match(readFileSync(join(dir, 'out', QA_TEXT), 'utf8'), /FAIL loop seam/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sans projet *-alive/, qa n’est pas lancé et le dit dans out/', async () => {
  const dir = makeJob(false);
  try {
    const run = async () => assert.fail('qa.py ne doit pas être lancé');
    assert.deepEqual(await runQa({ jobDir: dir, skillDir: '/skill', run }), { ran: false, fails: 0 });
    assert.match(readFileSync(join(dir, 'out', QA_TEXT), 'utf8'), /non lancé/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
