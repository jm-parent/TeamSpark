// Amélioration de la consigne : réécrit l'idée de l'utilisateur en mise en scène précise. Appel texte seul, sans outil ni fichier.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CopilotClient } from '@github/copilot-sdk';

export const IMPROVE_MAX_CHARS = 1500;
export const IMPROVE_TIMEOUT_MS = 60_000;

export const IMPROVE_SYSTEM = `Tu es directeur artistique. Tu écris le scénario d'une photo animée de 5 secondes (boucle MP4) à partir de l'idée d'un designer.
Réponds en français, exactement dans ce format :
### Mouvement
1. première étape visuelle
2. deuxième étape visuelle
3. (jusqu'à 5 étapes au total)
Chaque étape décrit une action visible et précise, dans l'ordre du temps : qui ou quoi bouge, comment, où, et ce qui reste à la fin (entrée, éclatement, décor qui se déploie, éléments qui se posent, logo qui se forme).
Garde les personnages, objets et intentions de l'utilisateur. N'invente ni nom ni texte absent de sa demande. Ne mets ni autre titre, ni commentaire, ni guillemets. Reste sous ${IMPROVE_MAX_CHARS} caractères.`;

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
