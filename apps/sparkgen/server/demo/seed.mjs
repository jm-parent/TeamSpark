// Prépare le job de démonstration hors ligne : storyboard fixe, puis MP4 et zip interactif rendus par le pipeline réel.
// Aucun appel au modèle, donc aucun token. Relancer la commande ne refait que ce qui manque. Usage : npm run demo:seed
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { METEO_EXAMPLE } from '../examples.mjs';
import { DEMO_JOB_ID } from '../jobs.mjs';
import { runWorker } from '../worker.mjs';

const serverDir = fileURLToPath(new URL('..', import.meta.url));

export async function seedDemo({ jobsDir = process.env.SPARKGEN_JOBS_DIR ?? join(serverDir, '..', '.jobs'), log = () => {} } = {}) {
  const dir = join(resolve(jobsDir), DEMO_JOB_ID);
  mkdirSync(dir, { recursive: true });
  const storyboard = structuredClone(METEO_EXAMPLE);
  writeFileSync(join(dir, 'request.json'), JSON.stringify({ script: storyboard.script }));
  writeFileSync(join(dir, 'storyboard.json'), JSON.stringify(storyboard, null, 2));
  const emit = (ev) => ev.type === 'log' && log(ev.text);
  if (!existsSync(join(dir, 'video.mp4'))) {
    log('Rendu de la vidéo');
    await runWorker({ mode: 'render', jobDir: dir, emit });
  }
  if (!existsSync(join(dir, 'interactive.zip'))) {
    log('Rendu du storyboard interactif');
    await runWorker({ mode: 'interactive', jobDir: dir, emit });
  }
  return dir;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  seedDemo({ log: (text) => console.log(text) })
    .then((dir) => console.log(`Démo prête : ${dir}`))
    .catch((err) => {
      console.error(`Démo impossible : ${err.message}`);
      process.exit(1);
    });
}
