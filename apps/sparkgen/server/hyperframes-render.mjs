// Rendu d'un segment du storyboard interactif avec HyperFrames, sans appel de modèle.
// Chaque scène devient une composition HTML avec une timeline GSAP en pause ; HyperFrames la place image par image
// et les animations CSS de la maquette sont posées à la même position. Les scènes sont ensuite assemblées par ffmpeg.
// Les zones des boutons restent mesurées dans Chromium (video.mjs), donc indépendantes du moteur de rendu.
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { spawn } from 'node:child_process';
import { FPS, VIEWPORT, measureZones, seekAnimations } from './video.mjs';

const require = createRequire(import.meta.url);
const GSAP_URL = 'https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js';

// Timeline en pause : HyperFrames la place à chaque image, puis on pose les animations CSS à la même position.
export function compositionFor({ id, html, duree }) {
  const { width, height } = VIEWPORT;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><script src="${GSAP_URL}"></script><style>html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;background:#000}#root{position:relative;width:${width}px;height:${height}px}.clip{position:absolute;inset:0;width:100%;height:100%}</style></head><body><div id="root" data-composition-id="${id}" data-start="0" data-duration="${duree}" data-width="${width}" data-height="${height}" data-fps="${FPS}"><div class="clip" data-start="0" data-duration="${duree}" data-track-index="0">${html}</div></div><script>${seekAnimations.toString()}
const tl = gsap.timeline({ paused: true });
tl.to({}, { duration: ${duree} }, 0);
const seek = tl.seek.bind(tl);
tl.seek = (t, suppress) => { seek(t, suppress); seekAnimations(tl.time() * 1000); };
window.__timelines["${id}"] = tl;
tl.seek(0);
</script></body></html>`;
}

// Lance le CLI HyperFrames installé avec SparkGen (version épinglée dans package.json) sur un dossier de composition.
function renderComposition(dir, output) {
  const bin = join(dirname(require.resolve('hyperframes/package.json')), 'bin', 'hyperframes.mjs');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [bin, 'render', dir, '--output', output, '--fps', String(FPS), '--quality', 'standard', '--format', 'mp4'], {
      cwd: dir,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`HyperFrames a échoué (${code}) : ${stderr.trim().slice(-300)}`))));
  });
}

// Assemble les scènes rendues en un seul MP4 de segment (réencodage pour garantir des flux identiques).
function concatScenes(parts, output) {
  const list = `${output}.list.txt`;
  writeFileSync(list, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
  const partial = `${output}.partial.mp4`;
  const args = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', partial];
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      rmSync(list, { force: true });
      if (code !== 0) return reject(new Error(`ffmpeg a échoué (${code}) : ${stderr.trim().slice(-300)}`));
      renameSync(partial, output);
      resolve();
    });
  });
}

// Même contrat que renderVideo pour renderInteractive : écrit `output` et renvoie les zones des libellés.
export async function renderSegmentHyperframes({ jobDir, scenes, output, labels = null, emit = () => {}, launchBrowser, measure = measureZones }) {
  const zones = labels ? await measure({ scenes, labels, launchBrowser }) : null;
  const work = join(jobDir, `hf-${basename(output, '.mp4')}`);
  rmSync(work, { recursive: true, force: true });
  const parts = [];
  try {
    for (const [index, scene] of scenes.entries()) {
      emit({ type: 'log', text: `HyperFrames : scène ${index + 1}/${scenes.length}` });
      const sceneDir = join(work, `scene-${index + 1}`);
      mkdirSync(sceneDir, { recursive: true });
      writeFileSync(join(sceneDir, 'index.html'), compositionFor({ id: `scene-${index + 1}`, html: scene.html, duree: scene.duree }));
      const mp4 = join(sceneDir, 'scene.mp4');
      await renderComposition(sceneDir, mp4);
      parts.push(mp4);
    }
    await concatScenes(parts, output);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return { frames: scenes.reduce((n, s) => n + Math.round(s.duree * FPS), 0), zones };
}
