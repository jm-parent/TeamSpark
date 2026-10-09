import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { buildManifest } from '../../extension/src/manifest.js';

const EXT_DIR = fileURLToPath(new URL('../../extension', import.meta.url));
const FOLDER = 'teamspark-extension';

// Le build de l'extension vise des origines fixées à la compilation : le manifeste du zip est réécrit pour l'origine de ce Studio.
export function buildExtensionZip(origin, { dir = EXT_DIR } = {}) {
  const dist = join(dir, 'dist');
  if (!existsSync(join(dist, 'background.js'))) throw new Error("L'extension n'est pas construite sur ce serveur (npm run extension:build).");
  const { version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const manifest = buildManifest({ origins: [origin], version });
  const files = { [`${FOLDER}/manifest.json`]: strToU8(JSON.stringify(manifest, null, 2)) };
  for (const name of readdirSync(dist)) if (name !== 'manifest.json') files[`${FOLDER}/${name}`] = new Uint8Array(readFileSync(join(dist, name)));
  return zipSync(files);
}
