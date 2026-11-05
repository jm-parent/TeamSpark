// Amélioration de la consigne : réécrit l'idée de l'utilisateur en mise en scène précise. Appel texte seul, sans outil ni fichier.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CopilotClient } from '@github/copilot-sdk';

export const IMPROVE_MAX_CHARS = 500;
export const IMPROVE_TIMEOUT_MS = 60_000;

export const IMPROVE_SYSTEM = `Tu es directeur artistique. Tu rédiges la mise en scène d'une photo animée de 5 secondes (boucle MP4) à partir de l'idée d'un designer.
Réécris l'idée en une description de mise en scène précise et concrète : éléments de décor, action et timing (entrée, sortie, mouvements), ambiance, couleurs et lumière.
Garde les personnages, objets et intentions de l'utilisateur. N'invente ni nom ni texte absent de sa demande.
Écris en français, en ${IMPROVE_MAX_CHARS} caractères au maximum. Réponds uniquement par la description, sans titre, sans guillemets ni commentaire.`;

export function improveMessage({ prompt, style }) {
  const cadre = style ? `Style visé : ${style.name}. ${style.brief}\n\n` : '';
  return `${cadre}Idée de l'utilisateur :\n${prompt}`;
}

export async function improveDescription({ prompt, style = null, model, token, timeoutMs = IMPROVE_TIMEOUT_MS }) {
  const baseDirectory = mkdtempSync(join(tmpdir(), 'wake-improve-'));
  const client = new CopilotClient({ useLoggedInUser: false, baseDirectory });
  let session = null;
  try {
    await client.start();
    session = await client.createSession({
      model,
      gitHubToken: token,
      availableTools: [],
      systemMessage: { mode: 'replace', content: IMPROVE_SYSTEM },
      onPermissionRequest: () => ({ kind: 'reject' }),
    });
    const reply = await session.sendAndWait({ prompt: improveMessage({ prompt, style }) }, timeoutMs);
    const text = reply?.data?.content?.trim() ?? '';
    if (!text) throw new Error('réponse vide.');
    return text.slice(0, IMPROVE_MAX_CHARS);
  } finally {
    await session?.disconnect().catch(() => {});
    await client.stop().catch(() => {});
    rmSync(baseDirectory, { recursive: true, force: true });
  }
}
