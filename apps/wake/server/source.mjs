// Contrôle de l'image source : elle doit être lisible, et son côté long est ramené à 2560 px au plus.
import { execFile } from 'node:child_process';
import { rename, rm } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const MAX_SOURCE_SIDE = 2560;

// Renvoie true si l'image a été réduite. Lève une erreur si ffprobe ne lit pas une image ;
// une erreur ENOENT (binaire absent) est relancée telle quelle, car c'est un problème serveur.
export async function fitSource(path, {
  ffmpeg = process.env.WAKE_FFMPEG || 'ffmpeg',
  ffprobe = process.env.WAKE_FFPROBE || 'ffprobe',
  max = MAX_SOURCE_SIDE,
} = {}) {
  let stdout;
  try {
    ({ stdout } = await run(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', path]));
  } catch (err) {
    if (err.code === 'ENOENT') throw err;
    throw new Error('Image illisible.');
  }
  const [width, height] = stdout.trim().split('x').map(Number);
  if (!(width > 0 && height > 0)) throw new Error('Image illisible.');
  if (Math.max(width, height) <= max) return false;

  // Écrit d'abord à côté, puis remplace : une réduction interrompue ne laisse pas d'image partielle.
  const tmp = join(dirname(path), `.fit${extname(path)}`);
  try {
    await run(ffmpeg, ['-y', '-v', 'error', '-i', path, '-vf', `scale=${max}:${max}:force_original_aspect_ratio=decrease`, '-frames:v', '1', tmp]);
    await rename(tmp, path);
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
  return true;
}
