import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildManifest, parseOrigins } from '../src/manifest.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const origins = parseOrigins(process.env.STUDIO_ORIGINS ?? 'http://localhost:5173,http://localhost:3001');
const { version } = JSON.parse(readFileSync(`${root}package.json`, 'utf8'));
const manifest = buildManifest({ origins, version }); // lève avant d'écrire quoi que ce soit si une origine est invalide

rmSync(`${root}dist`, { recursive: true, force: true });
mkdirSync(`${root}dist`, { recursive: true });

// Scripts classiques (les scripts de contenu et le service worker n'acceptent pas les modules ES).
await build({
  absWorkingDir: root,
  entryPoints: ['src/relay.js', 'src/background.js', 'src/recorder.js', 'src/controller.js'],
  outdir: 'dist',
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  logLevel: 'info',
});

copyFileSync(`${root}src/controller.html`, `${root}dist/controller.html`);
writeFileSync(`${root}dist/manifest.json`, JSON.stringify(manifest, null, 2));
console.log(`Extension construite dans apps/extension/dist (Studio : ${origins.join(', ')})`);