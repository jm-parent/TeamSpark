// Processus enfant SparkGen. Modes (SPARKGEN_MODE) :
// - storyboard : lit request.json, demande le storyboard au modèle, écrit storyboard.json (brouillon).
// - render : lit storyboard.json validé et rend les scènes une à une, sans re-planifier.
// Protocole : 1re ligne de stdin = token GitHub ; stdout = événements JSON, un par ligne (log, step, warning, error, done).
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { CopilotClient } from '@github/copilot-sdk';
import { buildRepairPrompt, buildStoryboardPrompt } from './prompts.mjs';
import { validateStoryboard } from './storyboard.mjs';

const FILE = 'storyboard.json';
const REQUEST = 'request.json';
const MAX_ATTEMPTS = 2;

export function extractJson(text) {
  const raw = String(text ?? '').trim();
  const candidates = [raw];
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) candidates.push(fenced[1].trim());
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(raw.slice(first, last + 1));

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Essai suivant : la réponse peut entourer le JSON de texte ou de balises Markdown.
    }
  }
  throw new Error('La réponse ne contient pas de JSON valide.');
}

// Un brouillon généré doit être en « draft » : le modèle ne peut pas valider lui-même un storyboard.
export function checkDraft(value) {
  const result = validateStoryboard(value);
  if (!result.ok) return result;
  if (value.status !== 'draft') return { ok: false, errors: ['status doit valoir « draft » à la génération.'] };
  return result;
}

export function parseStoryboardReply(reply) {
  let value;
  try {
    value = extractJson(reply);
  } catch (e) {
    return { ok: false, errors: [e.message] };
  }
  return checkDraft(value);
}

// Un seul nouvel essai, avec les erreurs de validation renvoyées au modèle. `ask(prompt)` est injectable (tests sans réseau).
export async function produceStoryboard({ ask, request, emit = () => {} }) {
  const prompt = buildStoryboardPrompt(request);
  let current = prompt;
  let errors = [];
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    emit({ type: 'log', text: `Appel du modèle (essai ${attempt}/${MAX_ATTEMPTS})` });
    const result = parseStoryboardReply(await ask(current));
    if (result.ok) return result;

    errors = result.errors;
    if (attempt < MAX_ATTEMPTS) {
      emit({ type: 'warning', text: `Réponse invalide, nouvel essai : ${errors[0]}` });
      current = buildRepairPrompt({ prompt, errors });
    }
  }
  return { ok: false, errors };
}

// Écriture atomique (tmp + rename) : un lecteur ne voit jamais un JSON à moitié écrit. Même principe que jobs.mjs.
export function writeAtomic(path, text) {
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, text);
    renameSync(tmp, path);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
}

function readJson(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

async function runStoryboard({ jobDir, ask, emit }) {
  const request = readJson(join(jobDir, REQUEST));
  if (!request) throw new Error('Requête de storyboard introuvable.');
  const path = join(jobDir, FILE);
  if (readJson(path)?.status === 'validated') throw new Error('Storyboard validé : génération refusée.');

  const result = await produceStoryboard({ ask, request: { extracts: [], images: [], instruction: '', ...request }, emit });
  if (!result.ok) {
    const details = result.errors.slice(0, 5).join(' ');
    throw new Error(`Le modèle n'a pas produit un storyboard valide après ${MAX_ATTEMPTS} essais : ${details}`);
  }
  writeAtomic(path, JSON.stringify(result.value, null, 2));
  emit({ type: 'step', id: 'storyboard' });
  emit({ type: 'done' });
}

// POINT D'EXTENSION (rendu vidéo) : le pipeline vidéo de Studio n'est pas réutilisable ici (il dépend du skill spark-gen,
// du brief Studio et de Hyperframes). Remplacer cette fonction par le rendu d'une scène : elle reçoit la scène et les options,
// et doit lancer une erreur si le rendu échoue. Par défaut, rien n'est généré et un avertissement le signale.
export async function renderSceneNotWired(scene, { emit }) {
  emit({ type: 'warning', text: `Rendu vidéo non branché : la scène ${scene.id} n'est pas générée.` });
}

async function runRender({ jobDir, renderScene, emit }) {
  const storyboard = readJson(join(jobDir, FILE));
  if (!storyboard) throw new Error('storyboard.json introuvable.');
  if (storyboard.status !== 'validated') throw new Error('Rendu refusé : le storyboard doit être validé (status « validated »).');
  const result = validateStoryboard(storyboard);
  if (!result.ok) throw new Error(`Storyboard invalide : ${result.errors.join(' ')}`);

  for (const scene of storyboard.scenes) {
    emit({ type: 'step', sceneId: scene.id });
    await renderScene(scene, { jobDir, options: storyboard.options, emit });
  }
  emit({ type: 'done' });
}

// Lance le mode demandé. Émet { type: 'error' } puis relance l'erreur en cas d'échec (le process sortira en code non nul).
export async function runWorker({ mode, jobDir, token = '', ask, renderScene = renderSceneNotWired, emit = defaultEmit }) {
  const redact = (s) => (token ? String(s).replaceAll(token, '***') : String(s));
  try {
    if (mode === 'storyboard') await runStoryboard({ jobDir: resolve(jobDir), ask, emit });
    else if (mode === 'render') await runRender({ jobDir: resolve(jobDir), renderScene, emit });
    else throw new Error(`Mode inconnu : ${mode}.`);
  } catch (e) {
    emit({ type: 'error', message: redact(e.message) });
    throw e;
  }
}

function defaultEmit(ev) {
  process.stdout.write(JSON.stringify(ev) + '\n');
}

// Client Copilot SDK, démarré au premier appel seulement (le mode render n'en a pas besoin).
// Aucun outil n'est autorisé : le modèle doit seulement répondre par du texte (le JSON).
export function createSdkAsk({ token, jobDir, timeoutMs = Number(process.env.SPARKGEN_TIMEOUT_MS) || 5 * 60_000 }) {
  let client;
  let session;
  const start = async () => {
    client = new CopilotClient({
      useLoggedInUser: false,
      baseDirectory: join(jobDir, '.copilot'),
      ...(process.env.SPARKGEN_LOG_LEVEL && { logLevel: process.env.SPARKGEN_LOG_LEVEL }),
    });
    await client.start();
    session = await client.createSession({
      ...(process.env.SPARKGEN_MODEL && { model: process.env.SPARKGEN_MODEL }),
      gitHubToken: token,
      workingDirectory: jobDir,
      availableTools: [],
      onPermissionRequest: () => ({ kind: 'reject', feedback: 'Aucun outil n’est nécessaire : réponds uniquement par du JSON.' }),
    });
  };
  return {
    ask: async (prompt) => {
      if (!session) await start();
      const response = await session.sendAndWait({ prompt }, timeoutMs);
      return response?.data?.content ?? '';
    },
    stop: async () => {
      await session?.disconnect().catch(() => {});
      await client?.stop().catch(() => {});
    },
  };
}

async function main() {
  const token = (await new Promise((res) => createInterface({ input: process.stdin }).once('line', res))).trim();
  const jobDir = resolve(process.env.SPARKGEN_JOB_DIR ?? '');
  const mode = process.env.SPARKGEN_MODE;
  const sdk = createSdkAsk({ token, jobDir });

  // Le runner nous termine au timeout : on arrête proprement le CLI Copilot avant de partir.
  process.on('SIGTERM', () => sdk.stop().finally(() => process.exit(143)));

  let code = 0;
  try {
    await runWorker({ mode, jobDir, token, ask: sdk.ask });
  } catch {
    code = 1;
  } finally {
    await sdk.stop();
  }
  process.exit(code);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
