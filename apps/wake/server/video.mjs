// Vidéo source : contrôle, analyse (plans et silences) par ffmpeg, puis remux du son d'origine et contrôle final.
import { execFile } from 'node:child_process';
import { rename, rm, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const FFMPEG = process.env.WAKE_FFMPEG || 'ffmpeg';
const FFPROBE = process.env.WAKE_FFPROBE || 'ffprobe';

export const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 240;
// Un rendu motionmaxxing en 1080p tourne à environ 7 images/s : 240 s dépassent le délai des images.
export const VIDEO_TIMEOUT_MS = 60 * 60_000;
export const APPROACHES = ['hybride', 'reinterpretation', 'habillage'];
export const DURATION_TOLERANCE_S = 0.05;
const CUT_THRESHOLD = 0.3;
const SILENCE = 'silencedetect=noise=-35dB:d=0.4';

const parseRate = (rate) => {
  const [num, den] = String(rate ?? '0/0').split('/').map(Number);
  return den > 0 ? num / den : 0;
};

export async function probeVideo(path, { ffprobe = FFPROBE } = {}) {
  let stdout;
  try {
    ({ stdout } = await run(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path], { maxBuffer: 8 * 1024 * 1024 }));
  } catch (err) {
    if (err.code === 'ENOENT') throw err;
    throw new Error('Vidéo illisible.');
  }
  const data = JSON.parse(stdout);
  const video = data.streams?.find((s) => s.codec_type === 'video');
  const audio = data.streams?.find((s) => s.codec_type === 'audio');
  return {
    format: String(data.format?.format_name ?? ''),
    duration: Number(data.format?.duration),
    // Durée de la piste vidéo seule : le conteneur prend la plus longue des pistes, audio compris.
    videoDuration: Number(video?.duration) || Number(data.format?.duration),
    width: Number(video?.width) || 0,
    height: Number(video?.height) || 0,
    fps: parseRate(video?.avg_frame_rate),
    hasVideo: Boolean(video),
    audioCodec: audio?.codec_name ?? null,
  };
}

// Renvoie le message d'erreur destiné à l'utilisateur, ou null si la vidéo est acceptable.
export function checkVideo(info) {
  if (!info.format.split(',').includes('mp4')) return 'Format non pris en charge (MP4 uniquement).';
  if (!info.hasVideo || !(info.width > 0 && info.height > 0)) return 'Aucune piste vidéo lisible.';
  if (!(info.duration > 0)) return 'Vidéo illisible.';
  if (info.duration > MAX_VIDEO_SECONDS) return `Vidéo trop longue (${MAX_VIDEO_SECONDS} s maximum).`;
  return null;
}

// Plans (détection de changement de plan) et silences, écrits dans analysis.json pour l'agent.
export async function analyzeVideo(path, outFile, info, { ffmpeg = FFMPEG } = {}) {
  const { stderr: cutsLog } = await run(ffmpeg, ['-hide_banner', '-nostats', '-i', path, '-an', '-vf', `select='gt(scene,${CUT_THRESHOLD})',showinfo`, '-f', 'null', '-'], { maxBuffer: 64 * 1024 * 1024 });
  const cuts = [...new Set([...cutsLog.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);

  const silences = [];
  if (info.audioCodec) {
    const { stderr: silenceLog } = await run(ffmpeg, ['-hide_banner', '-nostats', '-i', path, '-vn', '-af', SILENCE, '-f', 'null', '-'], { maxBuffer: 64 * 1024 * 1024 });
    let start = null;
    for (const line of silenceLog.split('\n')) {
      const open = line.match(/silence_start: ([\d.]+)/);
      const close = line.match(/silence_end: ([\d.]+)/);
      if (open) start = Number(open[1]);
      if (close && start !== null) {
        silences.push({ start, end: Number(close[1]) });
        start = null;
      }
    }
  }

  const analysis = {
    source: { duration: info.duration, width: info.width, height: info.height, fps: info.fps, hasAudio: Boolean(info.audioCodec) },
    cuts,
    silences,
  };
  await writeFile(outFile, JSON.stringify(analysis, null, 2));
  return analysis;
}

// Vrai si le fichier est un MP4 lisible en entier : un rendu encore en cours ou interrompu n'a pas d'atome moov.
export async function outputIsComplete(path, { ffprobe = FFPROBE } = {}) {
  try {
    const info = await probeVideo(path, { ffprobe });
    return info.hasVideo && info.duration > 0;
  } catch {
    return false;
  }
}

// Garde la piste vidéo rendue et la piste audio d'origine, sans ré-encodage : le son reste identique.
export async function remuxAudio(picture, source, output, { hasAudio, ffmpeg = FFMPEG } = {}) {
  const partial = `${output}.part`;
  const args = ['-y', '-v', 'error', '-i', picture, '-i', source, '-map', '0:v:0', ...(hasAudio ? ['-map', '1:a:0'] : []), '-c', 'copy', '-movflags', '+faststart', '-f', 'mp4', partial];
  try {
    await run(ffmpeg, args, { timeout: 10 * 60_000 });
    await rename(partial, output);
  } catch (err) {
    await rm(partial, { force: true });
    throw new Error(err.stderr?.trim() || err.message);
  }
}

const audioFingerprint = async (path, ffmpeg) => {
  const { stdout } = await run(ffmpeg, ['-v', 'error', '-i', path, '-map', '0:a:0', '-c', 'copy', '-f', 'md5', '-']);
  return stdout.trim();
};

// Contrôle final : même durée que la source et même son. Renvoie le message d'erreur, ou null.
export async function verifyMaxxed(source, output, { ffmpeg = FFMPEG, ffprobe = FFPROBE } = {}) {
  const [src, out] = await Promise.all([probeVideo(source, { ffprobe }), probeVideo(output, { ffprobe })]);
  if (!out.hasVideo) return 'Vidéo produite sans image.';
  if (Math.abs(out.videoDuration - src.videoDuration) > DURATION_TOLERANCE_S) {
    return `Durée différente de la vidéo d’origine (${out.videoDuration.toFixed(2)} s au lieu de ${src.videoDuration.toFixed(2)} s).`;
  }
  if (src.audioCodec && (await audioFingerprint(source, ffmpeg)) !== (await audioFingerprint(output, ffmpeg))) {
    return 'Le son ne correspond pas à la vidéo d’origine.';
  }
  return null;
}
