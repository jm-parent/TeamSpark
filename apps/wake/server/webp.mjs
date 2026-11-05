// Conversion MP4 -> WebP animé (boucle infinie, sans son) avec ffmpeg.
import { execFile } from 'node:child_process';
import { rename, rm } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const FFMPEG = process.env.WAKE_FFMPEG || 'ffmpeg';

// Écrit d'abord dans un fichier temporaire : une conversion interrompue ne laisse pas de WebP partiel.
export async function convertToWebp(input, output, { ffmpeg = FFMPEG } = {}) {
  const partial = `${output}.part`;
  try {
    await run(ffmpeg, ['-y', '-v', 'error', '-i', input, '-an', '-c:v', 'libwebp', '-q:v', '70', '-loop', '0', '-f', 'webp', partial], {
      timeout: 10 * 60_000,
    });
    await rename(partial, output);
  } catch (err) {
    await rm(partial, { force: true });
    throw new Error(err.stderr?.trim() || err.message);
  }
}
