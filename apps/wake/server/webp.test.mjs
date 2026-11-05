import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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

test('un WebP qui dépasse le plafond est refusé, aucun fichier ne reste', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-webp-'));
  try {
    const video = join(dir, 'in.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=12:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
    await assert.rejects(convertToWebp(video, join(dir, 'out.webp'), { maxBytes: 10 }), /trop lourd/);
    assert.deepEqual(readdirSync(dir), ['in.mp4']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un WebP sous le plafond est écrit sans fichier partiel', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-webp-'));
  try {
    const video = join(dir, 'in.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=12:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
    await convertToWebp(video, join(dir, 'out.webp'));
    assert.deepEqual(readdirSync(dir).sort(), ['in.mp4', 'out.webp']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
