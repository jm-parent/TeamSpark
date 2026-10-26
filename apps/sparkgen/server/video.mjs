// Rendu vidéo (moteur B) : assemble les maquettes HTML existantes, sans appel de modèle.
// Chaque scène est capturée image par image (animations CSS posées à l'instant voulu) ; les images
// passent dans un seul ffmpeg qui écrit video.mp4 dans le dossier du job.
// video.json est l'état du rendu et marque aussi le storyboard comme figé (lancement de la vidéo).
import { existsSync, appendFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';

export const FPS = 25;
// Une capture qui dépasse ce délai fait échouer le rendu au lieu de bloquer le job.
const SCREENSHOT_TIMEOUT_MS = 30_000;
export const VIEWPORT = { width: 1280, height: 720 };
const STATE = 'video.json';
const HYPERFRAMES_STATE = 'hyperframes.json';
const INTERACTIVE_STATE = 'interactive.json';
const MP4 = 'video.mp4';
const USAGE = 'usage.jsonl';

export const frameCount = (dureeSeconds) => Math.round(dureeSeconds * FPS);

// Le storyboard est figé dès qu'un rendu (moteur direct, HyperFrames ou interactif) est lancé.
export const isFrozen = (jobDir) =>
  [STATE, HYPERFRAMES_STATE, INTERACTIVE_STATE].some((name) => existsSync(join(jobDir, name)));
export const videoFile = (jobDir) => join(jobDir, MP4);

const readState = (jobDir, name) => {
  const path = join(jobDir, name);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
};

// Écriture atomique : l'API ne lit jamais un état à moitié écrit.
const writeState = (jobDir, name, state) => {
  const path = join(jobDir, name);
  const tmp = `${path}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, path);
};

export const readVideo = (jobDir) => readState(jobDir, STATE);
export const writeVideo = (jobDir, state) => writeState(jobDir, STATE, state);
export const readHyperframes = (jobDir) => readState(jobDir, HYPERFRAMES_STATE);
export const writeHyperframes = (jobDir, state) => writeState(jobDir, HYPERFRAMES_STATE, state);
export const readInteractive = (jobDir) => readState(jobDir, INTERACTIVE_STATE);
export const writeInteractive = (jobDir, state) => writeState(jobDir, INTERACTIVE_STATE, state);

// Un événement d'usage par appel facturé, pour le coût affiché à la fin.
export const appendUsage = (jobDir, event) => appendFileSync(join(jobDir, USAGE), JSON.stringify(event) + '\n');

export function readUsageEvents(jobDir) {
  const path = join(jobDir, USAGE);
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line));
}

// Document complet autour du fragment HTML de la maquette (le fragment ne contient que le conteneur racine).
export function documentFor(html) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${VIEWPORT.width}px;height:${VIEWPORT.height}px;overflow:hidden;background:#000}</style></head><body>${html}</body></html>`;
}

// Exécuté dans la page : pose toutes les animations CSS à l'instant `ms`, sans les laisser avancer.
function seekAnimations(ms) {
  for (const animation of document.getAnimations()) {
    animation.pause();
    animation.currentTime = ms;
  }
}

export async function launchChromium() {
  const { chromium } = await import('@playwright/test');
  // Le conteneur tourne sans utilisateur privilégié : le sandbox de Chrome n'est pas disponible.
  return chromium.launch({ executablePath: process.env.SPARKGEN_CHROME_PATH || undefined, args: ['--no-sandbox'] });
}

// Capture chaque scène image par image et les envoie à ffmpeg. `output` : fichier MP4 cible (par défaut video.mp4 du job).
// `onProgress` reçoit le nombre d'images faites.
export async function renderVideo({ jobDir, scenes, output = videoFile(jobDir), launchBrowser = launchChromium, emit = () => {}, onProgress = () => {} }) {
  const total = scenes.reduce((n, s) => n + frameCount(s.duree), 0);
  const partial = `${output}.partial.mp4`;
  const ffmpeg = spawn(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', 'pipe:0',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', partial],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  );
  let stderr = '';
  ffmpeg.stderr.on('data', (chunk) => (stderr += chunk));
  const encoded = new Promise((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', (code) => {
      console.error(`[video] ffmpeg terminé (code ${code})`);
      return code === 0 ? resolve() : reject(new Error(`ffmpeg a échoué (${code}) : ${stderr.trim().slice(-300)}`));
    });
  });
  // L'erreur est remontée plus bas ; ce catch évite un rejet non géré pendant la capture.
  encoded.catch(() => {});
  // Un ffmpeg mort ferme stdin : l'erreur d'écriture est remontée par `encoded`.
  ffmpeg.stdin.on('error', () => {});
  // Si ffmpeg meurt, `drain` n'arrive jamais : la course avec `encoded` fait remonter son erreur.
  const write = (buffer) => (ffmpeg.stdin.write(buffer) ? Promise.resolve() : Promise.race([new Promise((res) => ffmpeg.stdin.once('drain', res)), encoded]));

  let frame = 0;
  let browser;
  console.error(`[video] rendu de ${total} images (${scenes.length} scène(s))`);
  try {
    browser = await launchBrowser();
    console.error('[video] Chromium lancé');
    const page = await browser.newPage({ viewport: VIEWPORT });
    for (const [index, scene] of scenes.entries()) {
      emit({ type: 'log', text: `Capture de la scène ${index + 1}/${scenes.length}` });
      console.error(`[video] scène ${index + 1}/${scenes.length}`);
      await page.setContent(documentFor(scene.html), { waitUntil: 'load' });
      for (let f = 0; f < frameCount(scene.duree); f++) {
        await page.evaluate(seekAnimations, (f * 1000) / FPS);
        await write(await page.screenshot({ type: 'jpeg', quality: 92, timeout: SCREENSHOT_TIMEOUT_MS }));
        frame++;
        if (frame % FPS === 0 || frame === total) onProgress({ frame, frames: total });
      }
    }
    ffmpeg.stdin.end();
  } catch (e) {
    console.error(`[video] échec à l'image ${frame}/${total} : ${e.message}`);
    // ffmpeg attendrait des images indéfiniment : on le tue avant de remonter l'erreur.
    ffmpeg.kill();
    await encoded.catch(() => {});
    throw e;
  } finally {
    await browser?.close();
  }
  await encoded;
  renameSync(partial, output);
  return { frames: total };
}
