// Processus enfant StoryBoard (SPARKGEN_MODE=storyboard) : lit request.json ({ script }), demande le plan
// au modèle, écrit storyboard.json, puis génère la maquette HTML de chaque scène une à une (réécriture atomique).
// SPARKGEN_MODE=scene régénère seulement la maquette de scene.json ({ sceneId }) dans le storyboard existant.
// SPARKGEN_MODE=render assemble les maquettes en vidéo (video.mjs), sans appel de modèle.
// Protocole : 1re ligne de stdin = token GitHub ; stdout = événements JSON, un par ligne (log, step, warning, error, done).
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { CopilotClient } from '@github/copilot-sdk';
import { buildPlanPrompt, buildRepairPrompt, buildSceneHtmlPrompt } from './prompts.mjs';
import { sanitizeHtml } from './sanitize.mjs';
import { isZone, sameLabels, validateStoryboard } from './storyboard.mjs';
import { measureZones, readVideo, renderVideo, writeBrag, writeHyperframes, writeInteractive, writeRaea, writeVideo } from './video.mjs';
import { INTERACTIVE_ENGINES, planStory, renderInteractive } from './interactive.mjs';
import { renderSegmentAgent, SEGMENT_AGENTS } from './interactive-agent.mjs';
import { renderSegmentHyperframes } from './hyperframes-render.mjs';
import { HF_MP4, HF_OUTPUT, decideHyperframesPermission, describeHyperframesActivity, describeToolFailure, hyperframesPrompt } from './hyperframes.mjs';
import { BRAG_MP4, BRAG_OUTPUT, bragPrompt } from './brag.mjs';
import { RAEA_MP4, RAEA_OUTPUT, raeaPrompt } from './raea.mjs';


const FILE = 'storyboard.json';
const REQUEST = 'request.json';
const SCENE = 'scene.json';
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

// Le plan du modèle (thème + scènes) devient un storyboard v2 ; le script vient de l'utilisateur, jamais du modèle.
// Une option de choix sans cible (« sortie à vide ») est explicitement posée à null.
export function parsePlanReply(reply, script) {
  let value;
  try {
    value = extractJson(reply);
  } catch (e) {
    return { ok: false, errors: [e.message] };
  }
  const scenes = Array.isArray(value?.scenes) ? value.scenes.map(withoutHtml) : value?.scenes;
  return validateStoryboard({ version: 2, script, theme: value?.theme, scenes });
}

function withoutHtml({ html, ...scene }) {
  if (!Array.isArray(scene.choix)) return scene;
  const choix = scene.choix.map((c) => (c !== null && typeof c === 'object' ? { ...c, cible: c.cible ?? null } : c));
  return { ...scene, choix };
}


// Un seul nouvel essai, avec les erreurs de validation renvoyées au modèle. `ask(prompt)` est injectable (tests sans réseau).
export async function producePlan({ ask, script, emit = () => {} }) {
  const prompt = buildPlanPrompt({ script });
  let current = prompt;
  let errors = [];
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    emit({ type: 'log', text: `Plan du storyboard (essai ${attempt}/${MAX_ATTEMPTS})` });
    const result = parsePlanReply(await ask(current, 'plan'), script);
    if (result.ok) return result;

    errors = result.errors;
    if (attempt < MAX_ATTEMPTS) {
      emit({ type: 'warning', text: `Réponse invalide, nouvel essai : ${errors[0]}` });
      current = buildRepairPrompt({ prompt, errors });
    }
  }
  return { ok: false, errors };
}

// Maquettes générées en parallèle, au plus MOCKUP_CONCURRENCY à la fois. L'échec d'une scène n'arrête pas les autres : sa carte affichera « indisponible ».
// `save(storyboard)` est appelé après chaque maquette pour que le front les voie arriver une à une.
export const MOCKUP_CONCURRENCY = 4;

export async function produceMockups({ ask, storyboard, save, emit = () => {} }) {
  const total = storyboard.scenes.length;
  let next = 0;
  const lane = async () => {
    while (next < total) {
      const index = next++;
      emit({ type: 'log', text: `Maquette de la scène ${index + 1}/${total}` });
      try {
        await produceMockup({ ask, storyboard, index, save, emit });
      } catch (e) {
        delete storyboard.scenes[index].html;
        emit({ type: 'warning', text: `Scène ${index + 1} : maquette indisponible (${e.message})` });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(MOCKUP_CONCURRENCY, total) }, lane));
}

// Une seule maquette. Lève une erreur sans toucher à `html` : l'ancienne maquette reste si la nouvelle échoue.
// Pour une scène interactive, les boutons sont détectés tout de suite pour prévenir l'erreur avant le rendu vidéo.
export async function produceMockup({ ask, storyboard, index, save, emit = () => {}, detect = measureZones }) {
  const scene = storyboard.scenes[index];
  scene.html = sanitizeHtml(await ask(buildSceneHtmlPrompt({ storyboard, index }), `scene-${index + 1}`));
  save(storyboard);
  emit({ type: 'step', id: scene.id });
  if (scene.type === 'interactive') await detectButtons({ storyboard, scene, save, emit, detect });
}

// Détection des boutons d'une scène interactive. Ne lève jamais d'erreur : un échec garde la maquette et les zones déjà
// enregistrées (placement manuel), et l'utilisateur peut placer les boutons en mode édition.
export async function detectButtons({ storyboard, scene, save, emit = () => {}, detect = measureZones }) {
  const labels = scene.choix.map((c) => c.libelle);
  let zones = null;
  try {
    const found = await detect({ scenes: [scene], labels });
    if (Array.isArray(found) && found.length === labels.length && found.every(isZone)) zones = found;
  } catch (e) {
    emit({ type: 'warning', text: `Scène « ${scene.titre} » : détection des boutons impossible (${e.message})` });
    return;
  }
  if (zones) {
    save(storyboard, { id: scene.id, labels, zones });
    emit({ type: 'log', text: `Scène « ${scene.titre} » : boutons détectés` });
  } else {
    emit({ type: 'warning', text: `Scène « ${scene.titre} » : boutons non détectés, placez-les en mode édition.` });
  }
}

// Les maquettes sont écrites dans le storyboard **actuel** du disque : seul `html` est repris de la copie
// en mémoire. Ainsi les liens et positions modifiés pendant la génération ne sont pas écrasés.
// Les zones détectées ne s'appliquent que si les libellés du disque sont toujours ceux mesurés (sinon elles seraient fausses).
// ponytail: relit et réécrit le fichier entier à chaque maquette ; suffisant pour quelques dizaines de scènes.
export function saveMockups(path) {
  return (storyboard, detection = null) => {
    const current = readJson(path) ?? storyboard;
    const fresh = new Map(storyboard.scenes.map((s) => [s.id, s]));
    for (const scene of current.scenes) {
      const source = fresh.get(scene.id);
      if (!source) continue;
      if (source.html === undefined) delete scene.html;
      else scene.html = source.html;
      if (detection?.id === scene.id && sameLabels(scene.choix, detection.labels))
        scene.choix = scene.choix.map((c, i) => ({ ...c, zone: detection.zones[i] }));
    }
    writeAtomic(path, JSON.stringify(current, null, 2));
  };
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
  if (typeof request?.script !== 'string' || request.script.trim() === '') throw new Error('Script introuvable.');
  const path = join(jobDir, FILE);

  const result = await producePlan({ ask, script: request.script, emit });
  if (!result.ok) {
    const details = result.errors.slice(0, 5).join(' ');
    throw new Error(`Le modèle n'a pas produit un storyboard valide après ${MAX_ATTEMPTS} essais : ${details}`);
  }
  // Le design reste à valider (écran dédié) avant toute maquette : elles démarrent depuis la timeline.
  writeAtomic(path, JSON.stringify({ ...result.value, themeValidated: false }, null, 2));
  emit({ type: 'step', id: 'plan' });
  emit({ type: 'done' });
}

// Régénère la maquette d'une seule scène, dans le storyboard existant (les autres scènes sont conservées).
async function runScene({ jobDir, ask, emit }) {
  const sceneRequest = readJson(join(jobDir, SCENE));
  if (typeof sceneRequest?.sceneId !== 'string') throw new Error('Scène introuvable.');
  const path = join(jobDir, FILE);
  const storyboard = readJson(path);
  if (!storyboard) throw new Error('Storyboard introuvable.');
  const index = storyboard.scenes.findIndex((s) => s.id === sceneRequest.sceneId);
  if (index < 0) throw new Error('Scène introuvable.');

  emit({ type: 'log', text: `Régénération de la maquette de la scène ${index + 1}` });
  try {
    await produceMockup({ ask, storyboard, index, save: saveMockups(path), emit });
  } catch (e) {
    throw new Error(`Maquette indisponible (${e.message})`);
  }
  emit({ type: 'done' });
}

// Régénère toutes les maquettes d'un storyboard existant (après un changement de thème).
async function runMockups({ jobDir, ask, emit }) {
  const path = join(jobDir, FILE);
  const storyboard = readJson(path);
  if (!Array.isArray(storyboard?.scenes) || storyboard.scenes.length === 0) throw new Error('Storyboard introuvable.');
  await produceMockups({ ask, storyboard, save: saveMockups(path), emit });
  emit({ type: 'done' });
}

// Le storyboard est figé au lancement (video.json existe déjà) : le rendu ne fait que lire les maquettes.
async function runRender({ jobDir, emit }) {
  const storyboard = readJson(join(jobDir, FILE));
  if (!Array.isArray(storyboard?.scenes) || storyboard.scenes.length === 0) throw new Error('Storyboard introuvable.');
  if (storyboard.scenes.some((s) => !s.html)) throw new Error('Maquettes incomplètes : générez toutes les scènes avant la vidéo.');
  const state = readVideo(jobDir) ?? {};
  const startedAt = state.startedAt ?? new Date().toISOString();
  const started = Date.now();
  try {
    const { frames } = await renderVideo({
      jobDir,
      scenes: storyboard.scenes,
      emit,
      onProgress: (p) => writeVideo(jobDir, { status: 'rendering', startedAt, ...p }),
    });
    writeVideo(jobDir, { status: 'done', startedAt, endedAt: new Date().toISOString(), durationMs: Date.now() - started, frames });
    emit({ type: 'timing', step: 'render', durationMs: Date.now() - started });
    emit({ type: 'done' });
  } catch (e) {
    writeVideo(jobDir, { status: 'error', startedAt, error: e.message });
    throw e;
  }
}

// Storyboard interactif : un MP4 par segment linéaire, puis lecteur HTML et zip (interactive.mjs). Pas de modèle pour HyperFrames ;
// Brag et Raea montent chaque segment dans une session agent (interactive-agent.mjs).
async function runInteractive({ jobDir, emit, engine = 'hyperframes', ask }) {
  if (!INTERACTIVE_ENGINES.includes(engine)) throw new Error(`Moteur inconnu : ${engine}.`);
  const storyboard = readJson(join(jobDir, FILE));
  if (!Array.isArray(storyboard?.scenes) || storyboard.scenes.length === 0) throw new Error('Storyboard introuvable.');
  if (storyboard.scenes.some((s) => !s.html)) throw new Error('Maquettes incomplètes : générez toutes les scènes avant le storyboard interactif.');
  const plan = planStory({ scenes: storyboard.scenes, sorties: storyboard.sorties ?? [] });
  const skill = SEGMENT_AGENTS[engine]?.skill;
  const skillPath = skill ? join(process.env.SPARKGEN_SKILLS_DIR ?? '', skill) : null;
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  try {
    await renderInteractive({
      jobDir,
      plan,
      engine,
      emit,
      render: (seg) =>
        engine === 'hyperframes'
          ? renderSegmentHyperframes({ jobDir, scenes: seg.scenes, output: seg.output, labels: seg.labels, emit })
          : renderSegmentAgent({ engine, scenes: seg.scenes, theme: storyboard.theme, output: seg.output, workDir: seg.workDir, choix: seg.choix, skillPath, ask, emit }),
      readFile: (path) => readFileSync(path),
      onProgress: (p) => writeInteractive(jobDir, { status: 'rendering', startedAt, ...p }, engine),
    });
    writeInteractive(jobDir, { status: 'done', startedAt, endedAt: new Date().toISOString(), durationMs: Date.now() - started, segments: plan.segments.length }, engine);
    emit({ type: 'done' });
  } catch (e) {
    writeInteractive(jobDir, { status: 'error', startedAt, error: e.message }, engine);
    throw e;
  }
}

// Vidéos montées par une session agent (outils, permissions filtrées par hyperframes.mjs) à partir des scènes.
// Le fichier produit est copié à la racine du job : la route de téléchargement n'a pas à connaître son dossier de travail.
const AGENT_VIDEOS = {
  hyperframes: { label: 'HyperFrames', skill: 'hyperframes', output: HF_OUTPUT, mp4: HF_MP4, prompt: hyperframesPrompt, write: writeHyperframes },
  brag: { label: 'Brag', skill: 'brag', output: BRAG_OUTPUT, mp4: BRAG_MP4, prompt: bragPrompt, write: writeBrag },
  raea: { label: 'Raea', skill: null, output: RAEA_OUTPUT, mp4: RAEA_MP4, prompt: raeaPrompt, write: writeRaea },
};

async function runAgentVideo(mode, { jobDir, ask, emit }) {
  const { label, skill, output, mp4, prompt, write } = AGENT_VIDEOS[mode];
  const storyboard = readJson(join(jobDir, FILE));
  if (!Array.isArray(storyboard?.scenes) || storyboard.scenes.length === 0) throw new Error('Storyboard introuvable.');
  if (storyboard.scenes.some((s) => !s.html)) throw new Error(`Maquettes incomplètes : générez toutes les scènes avant la vidéo ${label}.`);
  const skillPath = skill ? join(process.env.SPARKGEN_SKILLS_DIR ?? '', skill) : null;
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  emit({ type: 'log', text: `${label} : montage de la vidéo à partir des scènes` });
  try {
    const reply = await ask(prompt({ jobDir, scenes: storyboard.scenes, theme: storyboard.theme, skillPath }), mode);
    const produced = join(jobDir, output, mp4);
    if (!existsSync(produced) || statSync(produced).size === 0) {
      const why = String(reply ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
      throw new Error(`${label} n’a pas produit de vidéo.${why ? ` Réponse de l’agent : ${why}` : ''}`);
    }
    copyFileSync(produced, join(jobDir, mp4));
    write(jobDir, { status: 'done', startedAt, endedAt: new Date().toISOString(), durationMs: Date.now() - started });
    emit({ type: 'done' });
  } catch (e) {
    write(jobDir, { status: 'error', startedAt, error: e.message });
    throw e;
  }
}



// Lance le mode demandé. Émet { type: 'error' } puis relance l'erreur en cas d'échec (le process sortira en code non nul).
export async function runWorker({ mode, jobDir, token = '', ask, engine = 'hyperframes', emit = defaultEmit }) {
  const redact = (s) => (token ? String(s).replaceAll(token, '***') : String(s));
  try {
    const dir = resolve(jobDir);
    if (mode === 'storyboard') await runStoryboard({ jobDir: dir, ask, emit });
    else if (mode === 'scene') await runScene({ jobDir: dir, ask, emit });
    else if (mode === 'mockups') await runMockups({ jobDir: dir, ask, emit });
    else if (mode === 'render') await runRender({ jobDir: dir, emit });
    else if (Object.hasOwn(AGENT_VIDEOS, mode)) await runAgentVideo(mode, { jobDir: dir, ask, emit });
    else if (mode === 'interactive') await runInteractive({ jobDir: dir, emit, engine, ask });
    else throw new Error(`Mode inconnu : ${mode}.`);
  } catch (e) {
    emit({ type: 'error', message: redact(e.message) });
    throw e;
  }
}

function defaultEmit(ev) {
  process.stdout.write(JSON.stringify(ev) + '\n');
}

// Client Copilot SDK, démarré au premier appel seulement. Une session par appel simultané (voir newSession).
// Par défaut aucun outil n'est autorisé : le modèle répond seulement par du texte (JSON, HTML ou script).
// `agent: true` (HyperFrames) ouvre les outils du SDK, mais chaque permission passe par decideHyperframesPermission.
// `onUsage` reçoit un événement par appel facturé, étiqueté par l'étape passée à `ask(prompt, étape)`.
// `onTiming` reçoit la durée d'un appel réussi (un appel en échec n'a pas de durée retenue).
export function createSdkAsk({ token, jobDir, agent = false, timeoutMs = Number(process.env.SPARKGEN_TIMEOUT_MS) || 5 * 60_000, onUsage = () => {}, onTiming = () => {}, onActivity = () => {}, onDenied = () => {}, onToolFailure = () => {} }) {
  let clientReady;
  const sessions = new Set();
  const idle = [];
  const skillsDirs = [process.env.SPARKGEN_SKILLS_DIR].filter(Boolean);
  const startClient = async () => {
    const client = new CopilotClient({
      useLoggedInUser: false,
      baseDirectory: join(jobDir, '.copilot'),
      ...(process.env.SPARKGEN_LOG_LEVEL && { logLevel: process.env.SPARKGEN_LOG_LEVEL }),
    });
    await client.start();
    return client;
  };
  // Une session par appel simultané. Les sessions libres sont réutilisées : un appel seul garde donc la même conversation qu'avant.
  const newSession = async (client) => {
    const entry = { label: 'ask' };
    entry.session = await client.createSession({
      ...(process.env.SPARKGEN_MODEL && { model: process.env.SPARKGEN_MODEL }),
      gitHubToken: token,
      workingDirectory: jobDir,
      ...(agent
        ? {
            skillDirectories: skillsDirs,
            onPermissionRequest: (request) => {
              const decision = decideHyperframesPermission(request, { jobDir, skillsDirs });
              if (decision.kind === 'reject') onDenied(request);
              return decision;
            },
          }
        : {
            availableTools: [],
            onPermissionRequest: () => ({ kind: 'reject', feedback: 'Aucun outil n’est nécessaire : réponds uniquement par du texte.' }),
          }),
    });
    entry.session.on('tool.execution_start', (e) => onActivity(e.data ?? {}));
    entry.session.on('tool.execution_complete', (e) => onToolFailure(e.data ?? {}));
    entry.session.on('assistant.usage', (e) => {
      const d = e.data ?? {};
      onUsage({
        step: entry.label,
        model: d.model,
        inputTokens: d.inputTokens,
        outputTokens: d.outputTokens,
        totalNanoAiu: d.copilotUsage?.totalNanoAiu,
      });
    });
    sessions.add(entry);
    return entry;
  };
  const closeEntry = async (entry) => {
    sessions.delete(entry);
    await entry.session.disconnect().catch(() => {});
  };
  return {
    ask: async (prompt, label = 'ask', attachments = []) => {
      clientReady ??= startClient();
      const entry = idle.pop() ?? (await newSession(await clientReady));
      entry.label = label;
      const started = Date.now();
      try {
        const response = await entry.session.sendAndWait({ prompt, ...(attachments.length && { attachments }) }, timeoutMs);
        onTiming({ step: label, durationMs: Date.now() - started });
        idle.push(entry);
        return response?.data?.content ?? '';
      } catch (e) {
        // Après un échec ou un timeout, la session peut encore travailler : on la ferme plutôt que de la réutiliser.
        await closeEntry(entry);
        throw e;
      }
    },
    stop: async () => {
      await Promise.all([...sessions].map(closeEntry));
      await clientReady?.then((client) => client.stop()).catch(() => {});
    },
  };
}

async function main() {
  const token = (await new Promise((res) => createInterface({ input: process.stdin }).once('line', res))).trim();
  const jobDir = resolve(process.env.SPARKGEN_JOB_DIR ?? '');
  const mode = process.env.SPARKGEN_MODE;
  const engine = process.env.SPARKGEN_ENGINE || 'hyperframes';
  const sdk = createSdkAsk({
    token,
    jobDir,
    agent: Object.hasOwn(AGENT_VIDEOS, mode) || (mode === 'interactive' && engine !== 'hyperframes'),
    onUsage: (usage) => defaultEmit({ type: 'usage', ...usage }),
    onTiming: (timing) => defaultEmit({ type: 'timing', ...timing }),
    onActivity: (data) => {
      const a = describeHyperframesActivity(data);
      defaultEmit(a.type === 'phase' ? { type: 'phase', id: a.id } : { type: 'log', text: a.text });
    },
    onToolFailure: (data) => {
      const text = describeToolFailure(data);
      if (text) defaultEmit({ type: 'log', text });
    },
    onDenied: (request) => {
      const target = request.commands?.map((c) => c.identifier).join(' ') || request.fileName || request.path || request.url || '';
      defaultEmit({ type: 'log', text: `Permission refusée (${request.kind}) : ${target}`.slice(0, 160) });
    },
  });

  // Le runner nous termine au timeout : on arrête proprement le CLI Copilot avant de partir.
  process.on('SIGTERM', () => sdk.stop().finally(() => process.exit(143)));

  let code = 0;
  try {
    await runWorker({ mode, jobDir, token, engine, ask: sdk.ask });
  } catch {
    code = 1;
  } finally {
    await sdk.stop();
  }
  process.exit(code);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
