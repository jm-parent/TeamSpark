import { execFileSync } from 'node:child_process';

// Moteurs de rendu vidéo proposés à l'utilisateur. Le moteur IA (Copilot ou Foundry) est une autre notion, portée par le job.
export const VIDEO_ENGINES = ['brag', 'hyperframes', 'raea'];
export const DEFAULT_VIDEO_ENGINE = 'brag';

// raea n'est pas dans l'image de base (glibc trop ancienne) : il n'est proposé que si la commande est présente sur le serveur.
let raeaInstalled;
const commandExists = (name) => {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [name], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
export const raeaAvailable = () => (raeaInstalled ??= commandExists('raea'));

export const videoEngineFor = (value) => (VIDEO_ENGINES.includes(value) ? value : DEFAULT_VIDEO_ENGINE);

export const availableVideoEngines = () => ({ brag: true, hyperframes: true, raea: raeaAvailable() });
