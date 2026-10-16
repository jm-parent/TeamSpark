import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CopilotClient } from '@github/copilot-sdk';
import { createGuard } from './guard.mjs';

export const VIDEO = 'video.mp4';
const TIMEOUT_MS = Number(process.env.SPARKGEN_RENDER_TIMEOUT_MS) || 30 * 60_000;

// Le storyboard validé est le contrat : l'agent ne re-planifie pas les scènes.
export function buildRenderPrompt(storyboard) {
  const { options, scenes } = storyboard;
  const total = scenes.reduce((sum, s) => sum + s.duree, 0);
  const list = scenes.map((s, i) => {
    const source = s.visuel.source ? ` (${s.visuel.source})` : '';
    return `${i + 1}. [${s.id}] ${s.titre} : ${s.duree} s. Message : ${s.message}. Texte à l’écran : « ${s.texte_ecran} ». Visuel : ${s.visuel.type}${source}.`;
  });
  return [
    `Tu produis une vidéo de ${total} secondes à partir du storyboard validé ci-dessous (fichier storyboard.json dans le dossier courant).`,
    'Le storyboard est le contrat : même nombre de scènes, même ordre, mêmes durées, mêmes textes à l’écran. N’ajoute, ne supprime et ne réécris aucune scène. Ne re-planifie pas.',
    `Langue : ${options.langue}. Ton : ${options.ton || 'non précisé'}. Logo : ${options.logo}. Part des images : ${options.imageUsage} %.`,
    '',
    'Scènes :',
    ...list,
    '',
    'Étapes :',
    '1. Lis le skill hyperframes une seule fois, puis écris une composition HTML dans ./composition/index.html : une section par scène, dans l’ordre, de la durée indiquée.',
    `2. Valide avec « npx --yes hyperframes check », puis rends avec « npx --yes hyperframes render --output ${VIDEO} » (adapte les arguments selon le skill hyperframes-cli). Le téléchargement du CLI par npx est autorisé ; ne cherche pas hyperframes avec which ou Get-Command.`,
    `3. Vérifie que ${VIDEO} existe, puis termine par un court récapitulatif. N’invente rien.`,
    'Le dossier courant est déjà le dossier du job : ne fais ni cd ni Set-Location. Utilise uniquement des chemins relatifs (sans « .. » ni chemin absolu). Ne réinstalle aucun skill. Ne lis que les fichiers du dossier courant et des skills.',
  ].join('\n');
}

// Le rendu n'est réussi que si la vidéo existe : un agent qui s'arrête sans produire de fichier fait échouer le job.
export function checkVideo(jobDir) {
  const path = join(jobDir, VIDEO);
  if (!existsSync(path) || statSync(path).size === 0) throw new Error(`La vidéo n'a pas été produite : ${VIDEO} absent.`);
}

// Une session Copilot par rendu, avec les skills hyperframes et le garde des outils. `emit` reçoit les logs du garde.
export function createAgentRender({ token, skillsDir = join(homedir(), '.agents', 'skills'), model, timeoutMs = TIMEOUT_MS }) {
  return async (storyboard, { jobDir, emit = () => {} }) => {
    const { guard } = createGuard({ jobDir, skillsDir, log: (text) => emit({ type: 'log', text }) });
    const client = new CopilotClient({ useLoggedInUser: false, baseDirectory: join(jobDir, '.copilot') });
    try {
      await client.start();
      const session = await client.createSession({
        ...(model && { model }),
        gitHubToken: token,
        workingDirectory: jobDir,
        skillDirectories: [skillsDir],
        onPermissionRequest: guard,
      });
      emit({ type: 'log', text: 'Rendu de la vidéo en cours' });
      await session.sendAndWait({ prompt: buildRenderPrompt(storyboard) }, timeoutMs);
      await session.disconnect().catch(() => {});
    } finally {
      await client.stop().catch(() => {});
    }
  };
}
