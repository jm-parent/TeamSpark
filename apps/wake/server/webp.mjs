// Conversion MP4 -> WebP animé (boucle infinie, sans son) avec ffmpeg.
import { execFile } from 'node:child_process';
import { rename, rm, stat } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const FFMPEG = process.env.WAKE_FFMPEG || 'ffmpeg';
// Plafond de taille : au-delà, on réduit les images par seconde puis la qualité (comme encode.py).
export const MAX_WEBP_BYTES = 8 * 1024 * 1024;
const ATTEMPTS = [
  { fps: null, quality: 70 },
  { fps: 15, quality: 70 },
  { fps: 12, quality: 50 },
];

// Écrit d'abord dans un fichier temporaire : une conversion interrompue ne laisse pas de WebP partiel.
export async function convertToWebp(input, output, { ffmpeg = FFMPEG, maxBytes = MAX_WEBP_BYTES } = {}) {
  const partial = `${output}.part`;
  try {
    for (const { fps, quality } of ATTEMPTS) {
      const args = ['-y', '-v', 'error', '-i', input, '-an'];
      if (fps) args.push('-r', String(fps));
      args.push('-c:v', 'libwebp', '-q:v', String(quality), '-loop', '0', '-f', 'webp', partial);
      await run(ffmpeg, args, { timeout: 10 * 60_000 });
      if ((await stat(partial)).size <= maxBytes) {
        await rename(partial, output);
        return;
      }
    }
    throw new Error(`WebP trop lourd même réduit (plafond ${MAX_WEBP_BYTES} octets)`);
  } catch (err) {
    await rm(partial, { force: true });
    throw new Error(err.stderr?.trim() || err.message);
  }
}
