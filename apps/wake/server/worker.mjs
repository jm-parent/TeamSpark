// Worker Wake : pilote lemo-wake via le SDK Copilot pour un job. Une ligne JSON par événement sur stdout.
// Ne jamais attendre session.idle (il ne vient pas toujours) : on surveille le fichier de sortie et l'activité.
import { appendFileSync, readFileSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { CopilotClient } from '@github/copilot-sdk';
import { createPermissionGate, unattendedInput } from './permissions.mjs';
import { buildPrompt, buildVideoPrompt } from './prompt.mjs';
import { DEFAULT_MODEL } from './models.mjs';
import { JOURNAL } from './logs.mjs';
import { createSkillsDir, removeSkillsDir } from './skills.mjs';
import { runQa } from './qa.mjs';
import { outputIsComplete } from './video.mjs';
import { describeSessionError } from './runner.mjs';

// Tout ce qui sort sur stdout doit être du JSON : les logs éventuels du SDK partent sur stderr.
// Chaque événement est horodaté et recopié dans le journal du job (export complet).
const journal = join(process.env.WAKE_JOB_DIR ?? '.', JOURNAL);
const emit = (event) => {
  const line = JSON.stringify({ ts: new Date().toISOString(), ...event });
  try {
    appendFileSync(journal, `${line}\n`);
  } catch {
    // Le journal sert au diagnostic : son échec ne doit pas arrêter la génération.
  }
  return new Promise((resolve) => process.stdout.write(`${line}\n`, resolve));
};
console.log = console.error;

// Une erreur non interceptée (ex. dans un écouteur d'événements du SDK) arrêtait le worker sans message : on la signale.
const fatal = (error) => {
  appendFileSync(join(process.env.WAKE_JOB_DIR ?? '.', 'worker-error.log'), `${new Date().toISOString()} ${error?.stack ?? error}\n`);
  emit({ type: 'error', message: String(error?.message ?? error).slice(0, 300) }).finally(() => process.exit(1));
};
process.on('uncaughtException', fatal);
process.on('unhandledRejection', fatal);

const jobDir = process.env.WAKE_JOB_DIR;
const skillDir = process.env.WAKE_SKILL_DIR;
const style = JSON.parse(process.env.WAKE_STYLE ?? '{}');
const userPrompt = process.env.WAKE_USER_PROMPT ?? '';
const model = process.env.WAKE_MODEL || DEFAULT_MODEL;
const timeoutMs = Number(process.env.WAKE_TIMEOUT_MS ?? 25 * 60_000);
const IDLE_AFTER_OUTPUT_MS = Number(process.env.WAKE_IDLE_AFTER_OUTPUT_MS ?? 2 * 60_000);
const WATCH_EVERY_MS = 5_000;
// Réserve gardée après l'échéance de l'agent : remux du son, contrôle et QA se font après son arrêt.
const POST_RENDER_MARGIN_MS = 10 * 60_000;
const mode = process.env.WAKE_MODE || 'image';
const OUTPUT = process.env.WAKE_OUTPUT_PATH || join(jobDir, 'out', 'animated.mp4');
const sourcePath = process.env.WAKE_SOURCE_PATH;
const analysisPath = process.env.WAKE_ANALYSIS_PATH;
const approach = process.env.WAKE_APPROACH;
let skillsDir = null;

function readToken() {
  return new Promise((resolve, reject) => {
    const rl = createInterface({ input: process.stdin });
    rl.once('line', (line) => {
      resolve(line.trim());
      rl.close();
    });
    rl.once('close', () => reject(new Error('Jeton absent.')));
  });
}

// Sortie prête : présente, non vide et plus de 3 s sans modification (évite de lire un fichier en cours d'écriture).
function outputReady() {
  try {
    const s = statSync(OUTPUT);
    return s.size > 0 && Date.now() - s.mtimeMs > 3_000;
  } catch {
    return false;
  }
}

// En mode vidéo, la sortie doit en plus être un MP4 entier : un rendu en cours d'écriture ou interrompu est refusé.
async function readyOutput() {
  return outputReady() && (mode !== 'video' || (await outputIsComplete(OUTPUT)));
}

async function main() {
  const token = await readToken();
  const client = new CopilotClient({ useLoggedInUser: false, baseDirectory: join(jobDir, '.copilot') });
  await client.start();

  let finished = false;
  let lastActivity = Date.now();
  let timer = null;
  let sessionError = null;
  skillsDir = mode === 'video' ? createSkillsDir(skillDir, 'motionmaxxing') : createSkillsDir(skillDir);

  const finish = async (ok, message) => {
    if (finished) return;
    finished = true;
    clearInterval(timer);
    await session.disconnect().catch(() => {});
    await client.stop().catch(() => {});
    removeSkillsDir(skillsDir);
    if (ok && mode === 'image') await runQa({ jobDir, skillDir, sourcePath }).catch((err) => console.error(`qa : ${err.message}`));
    await (ok ? emit({ type: 'done' }) : emit({ type: 'error', message: message ?? 'Échec.' }));
    process.exit(ok ? 0 : 1);
  };

  const settle = async () => {
    if (await readyOutput()) return finish(true);
    const fallback = mode === 'video' ? 'Session terminée avant la fin du rendu vidéo.' : 'Session terminée sans vidéo.';
    finish(false, describeSessionError(sessionError, fallback));
  };

  const session = await client.createSession({
    model,
    gitHubToken: token,
    workingDirectory: jobDir,
    skillDirectories: [skillsDir],
    onPermissionRequest: createPermissionGate({ jobDir, skillDir }),
    // Aucun humain ne répond : la question reçoit une réponse immédiate au lieu de bloquer le job.
    onUserInputRequest: (request) => {
      emit({ type: 'user_input', question: String(request?.question ?? '').slice(0, 300) });
      return unattendedInput(request);
    },
  });

  const toolStarts = new Map();
  session.on((event) => {
    lastActivity = Date.now();
    const type = event.type;
    if (type === 'tool.execution_start') {
      const name = event.data?.toolName ?? '';
      const callId = event.data?.toolCallId ?? '';
      toolStarts.set(callId, Date.now());
      emit({ type: 'tool', callId, name, args: event.data?.arguments ?? {} });
    } else if (type === 'tool.execution_complete') {
      const callId = event.data?.toolCallId ?? '';
      const started = toolStarts.get(callId);
      toolStarts.delete(callId);
      emit({
        type: 'tool_done',
        callId,
        success: event.data?.success === true,
        durationMs: started === undefined ? null : Date.now() - started,
      });
    } else if (type === 'assistant.usage') {
      const d = event.data ?? {};
      emit({
        type: 'usage',
        data: { model: d.model, inputTokens: d.inputTokens, outputTokens: d.outputTokens, duration: d.duration },
      });
    } else if (type === 'session.error') {
      // Le SDK signale ici quota, modèle ou authentification ; la session se termine ensuite (session.idle).
      sessionError = event.data?.message ?? null;
      emit({ type: 'session_error', message: String(sessionError ?? '').slice(0, 300) });
    } else if (type === 'session.idle') {
      settle();
    }
  });

  const started = Date.now();
  timer = setInterval(async () => {
    const now = Date.now();
    const ready = await readyOutput();
    if (ready && now - lastActivity > IDLE_AFTER_OUTPUT_MS) return finish(true);
    if (now - started > timeoutMs) return finish(ready, ready ? null : 'Délai dépassé sans vidéo.');
  }, WATCH_EVERY_MS);

  const prompt = mode === 'video'
    ? buildVideoPrompt({
      jobDir,
      skillDir,
      sourcePath,
      analysisPath,
      outputPath: OUTPUT,
      approach,
      userPrompt,
      deadline: new Date(started + timeoutMs - POST_RENDER_MARGIN_MS).toISOString(),
      info: JSON.parse(readFileSync(analysisPath, 'utf8')).source,
    })
    : buildPrompt({ jobDir, skillDir, sourcePath, style, userPrompt });
  await session.send({ prompt });
}

main().catch(async (error) => {
  appendFileSync(join(jobDir ?? '.', 'worker-error.log'), `${new Date().toISOString()} ${error?.stack ?? error}\n`);
  if (skillsDir) removeSkillsDir(skillsDir);
  await emit({ type: 'error', message: String(error?.message ?? error).slice(0, 300) });
  process.exit(1);
});
