import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { convertToWebp } from './webp.mjs';

test('une conversion ffmpeg en échec ne laisse ni WebP ni fichier partiel', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-webp-'));
  try {
    writeFileSync(join(dir, 'in.mp4'), 'mp4');
    await assert.rejects(convertToWebp(join(dir, 'in.mp4'), join(dir, 'out.webp'), { ffmpeg: join(dir, 'ffmpeg-absent') }));
    assert.deepEqual(readdirSync(dir), ['in.mp4']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
