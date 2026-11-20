import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATEGORIES, STYLES } from './styles.mjs';
import { improveMessage, IMPROVE_SYSTEM } from './improve.mjs';
import { decideRequest, unattendedInput } from './permissions.mjs';
import { buildTree, toMarkdown } from './logs.mjs';
import { createSkillsDir, removeSkillsDir } from './skills.mjs';
import { createProgressTracker, STEPS } from './progress.mjs';
import { createApp as creerAppReelle } from './app.mjs';
import { buildPrompt, buildVideoPrompt } from './prompt.mjs';
import { describeExit, describeSessionError, workerEnv } from './runner.mjs';
import { DEFAULT_MODEL, MODELS, isKnownModel } from './models.mjs';
import { aggregate, buildJobStat, readJobStats, STATS_FILE, writeJobStat } from './stats.mjs';
import { isAdmin, parseLogins } from './admin.mjs';
import { listJobs, RETENTION_MS } from './jobs.mjs';
import { checkVideo, outputIsComplete, remuxAudio, VIDEO_TIMEOUT_MS, verifyMaxxed } from './video.mjs';
import { readAccountQuota } from './quota.mjs';

const jobDir = join(tmpdir(), 'wake-job');
const skillDir = join(tmpdir(), 'wake-skill');
const scripts = join(skillDir, 'scripts');

const postImprove = (app, body) =>
  app.request('/api/wake/prompt/improve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

// Convertisseur factice : recopie le MP4 en « WebP », sans ffmpeg.
const fakeConvert = async (input, output) => writeFileSync(output, readFileSync(input));

// Les uploads de ces tests sont de faux octets : on court-circuite la lecture ffprobe (le test dédié la garde).
const createApp = (options) => creerAppReelle({ prepareSource: async () => false, ...options });

const attendre = async (condition) => {
  for (let i = 0; i < 200; i++) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail('délai dépassé');
};

test('le catalogue propose 9 styles uniques rangés en 3 catégories, chacun avec son résumé', () => {
  assert.equal(STYLES.length, 9);
  assert.equal(new Set(STYLES.map((s) => s.slug)).size, 9);
  assert.equal(CATEGORIES.length, 3);
  for (const style of STYLES) {
    assert.ok(CATEGORIES.includes(style.category), style.slug);
    assert.ok(style.resume && style.icone && style.brief, style.slug);
  }
});

test('le message d’amélioration reprend le style visé et la consigne', () => {
  const avecStyle = improveMessage({ prompt: 'deux mariés', style: STYLES[0] });
  assert.ok(avecStyle.includes(STYLES[0].brief));
  assert.ok(avecStyle.includes('deux mariés'));
  assert.ok(!improveMessage({ prompt: 'idée' }).includes('Style visé'));
});

test('l’API améliore la consigne et refuse les cas invalides sans appeler l’améliorateur', async () => {
  let received = null;
  const app = createApp({
    improver: async (opts) => {
      received = opts;
      return 'x'.repeat(1600);
    },
    token: () => 'jeton-test',
    skillDir: null,
    jobsDir: tmpdir(),
  });
  assert.equal((await postImprove(app, { prompt: '  ' })).status, 400);
  assert.equal((await postImprove(app, { prompt: 'a'.repeat(1501) })).status, 400);
  assert.equal((await postImprove(app, { prompt: 'idée', style: 'inconnu' })).status, 400);
  assert.equal((await postImprove(app, { prompt: 'idée', model: 'inconnu' })).status, 400);
  assert.equal(received, null);

  const ok = await postImprove(app, { prompt: 'deux mariés', style: STYLES[0].slug, model: DEFAULT_MODEL });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).prompt.length, 1500);
  assert.equal(received.style.slug, STYLES[0].slug);
  assert.equal(received.token, 'jeton-test');
});

test('l’amélioration répond 503 sans jeton et 502 si l’appel échoue', async () => {
  const sansJeton = createApp({
    improver: () => assert.fail('ne doit pas être appelé'),
    token: () => '',
    skillDir: null,
    jobsDir: tmpdir(),
  });
  assert.equal((await postImprove(sansJeton, { prompt: 'idée' })).status, 503);

  const enEchec = createApp({
    improver: async () => {
      throw new Error('délai dépassé');
    },
    token: () => 'jeton-test',
    skillDir: null,
    jobsDir: tmpdir(),
  });
  assert.equal((await postImprove(enEchec, { prompt: 'idée' })).status, 502);
});

test('le dossier de skills ne contient que wake, et son nettoyage ne touche pas le skill', () => {
  const skill = mkdtempSync(join(tmpdir(), 'wake-skill-test-'));
  writeFileSync(join(skill, 'SKILL.md'), '---\nname: wake\n---\n');
  const root = createSkillsDir(skill);
  try {
    assert.deepEqual(readdirSync(root), ['wake']);
    assert.equal(existsSync(join(root, 'wake', 'SKILL.md')), true);
  } finally {
    removeSkillsDir(root);
  }
  assert.equal(existsSync(root), false);
  assert.equal(existsSync(join(skill, 'SKILL.md')), true);
  rmSync(skill, { recursive: true, force: true });
});

test('la porte autorise les commandes PowerShell du skill et refuse le reste', () => {
  const allow = (commandSegments) => decideRequest({ kind: 'shell', commandSegments }, { jobDir, skillDir }).kind;
  assert.equal(allow([{ identifier: 'Get-ChildItem' }]), 'approve-once');
  assert.equal(allow([{ identifier: 'python' }]), 'approve-once');
  assert.equal(allow([{ identifier: 'Remove-Item' }]), 'reject');
  assert.equal(allow([]), 'reject');
});

test('la porte accepte un appel & <scripts> et refuse un autre chemin', () => {
  const expr = (fullCommandText) => ({ identifier: '<command with expression as name>', fullCommandText });
  const decide = (seg) => decideRequest({ kind: 'shell', commandSegments: [seg] }, { jobDir, skillDir }).kind;
  assert.equal(decide(expr(`& '${scripts}\\models.py' consent no`)), 'approve-once');
  assert.equal(decide(expr(`& 'C:\\evil\\run.ps1'`)), 'reject');
});

test('la porte refuse les redirections d’écriture dans le shell', () => {
  const kind = decideRequest(
    { kind: 'shell', commandSegments: [{ identifier: 'node' }], hasWriteFileRedirection: true },
    { jobDir, skillDir },
  ).kind;
  assert.equal(kind, 'reject');
});

test('la porte limite les écritures au dossier du job et les lectures au job ou au skill', () => {
  const decide = (request) => decideRequest(request, { jobDir, skillDir }).kind;
  assert.equal(decide({ kind: 'write', fileName: join(jobDir, 'out', 'a.mp4') }), 'approve-once');
  assert.equal(decide({ kind: 'write', fileName: join(tmpdir(), 'other.txt') }), 'reject');
  assert.equal(decide({ kind: 'read', path: join(skillDir, 'SKILL.md') }), 'approve-once');
  assert.equal(decide({ kind: 'read', path: 'C:\\Windows\\win.ini' }), 'reject');
  assert.equal(decide({ kind: 'mystere' }), 'reject');
});

test('la progression ne recule jamais et se termine à 100 %', () => {
  const tracker = createProgressTracker();
  tracker.observe('bash', { command: 'ffmpeg encode mp4' });
  tracker.observe('view', { path: 'image' });
  const states = tracker.snapshot().map((s) => s.state);
  assert.deepEqual(states.slice(0, 5), ['done', 'done', 'done', 'done', 'done']);
  assert.equal(states[5], 'active');
  assert.ok(tracker.snapshot(true).every((s) => s.state === 'done'));
  assert.equal(STEPS.length, 6);
});

test('lire un script ni écrire un contenu ne lance pas d’étape', () => {
  const tracker = createProgressTracker();
  tracker.observe('view', { path: '/opt/lemo-wake/skills/wake/scripts/encode.py' });
  tracker.observe('create', { path: 'index.html', content: 'loop frame mask ffmpeg' });
  tracker.observe('apply_patch', '*** Begin Patch\n*** Update File: /data/job/quote/src/index.html\n+ loop frame mask');
  const states = tracker.snapshot().map((s) => s.state);
  assert.equal(states[0], 'active');
  assert.ok(states.slice(1).every((s) => s === 'pending'));
  tracker.observe('bash', { command: 'python3 /opt/lemo-wake/skills/wake/scripts/encode.py' });
  assert.equal(tracker.snapshot()[5].state, 'active');
});

test('chaque étape garde son journal et ses horodatages', () => {
  const tracker = createProgressTracker();
  tracker.observe('view', { path: 'image' });
  tracker.observe('bash', { command: 'ffmpeg encode mp4' });
  tracker.log('Erreur : quota dépassé');
  const steps = tracker.snapshot();
  assert.deepEqual(steps[0].log, ['view {"path":"image"}']);
  assert.deepEqual(steps[5].log, ['bash {"command":"ffmpeg encode mp4"}', 'Erreur : quota dépassé']);
  assert.ok(steps[0].startedAt && steps[0].endedAt);
  assert.ok(steps[5].startedAt && steps[5].endedAt === null);
  tracker.finish();
  assert.ok(tracker.snapshot(true)[5].endedAt);
});

test('une étape sautée par la progression est marquée sautée, et les étapes traversées ne restent pas en attente', () => {
  const tracker = createProgressTracker();
  tracker.observe('view', { path: 'image' });
  tracker.observe('bash', { command: 'ffmpeg encode mp4' });
  const steps = tracker.snapshot();
  assert.equal(steps[1].skipped, true);
  assert.equal(steps[1].state, 'done');
  assert.equal(steps[0].skipped, false);
  assert.equal(steps[5].skipped, false);
});

test('une question de l’agent reçoit une réponse immédiate, sans attendre un utilisateur', () => {
  const answer = unattendedInput({ question: 'Quel format ?' });
  assert.equal(typeof answer.answer, 'string');
  assert.ok(answer.answer.length > 0);
  assert.equal(answer.wasFreeform, true);
});

test('l’arborescence range chaque appel dans son étape, avec sa durée et son résultat, et sort en Markdown', () => {
  const at = (ms) => new Date(ms).toISOString();
  const job = {
    id: 'abcdef12-0000-4000-8000-000000000000', title: 'Test', kind: 'video', status: 'done', error: null,
    createdAt: 0, endedAt: 600_000,
    steps: [
      { label: 'Analyse', state: 'done', startedAt: 1_000, endedAt: 5_000, skipped: false },
      { label: 'Conception', state: 'done', startedAt: null, endedAt: null, skipped: true },
      { label: 'Rendu', state: 'done', startedAt: 5_000, endedAt: 600_000, skipped: false },
    ],
  };
  const events = [
    { type: 'tool', ts: at(2_000), callId: 'c1', name: 'view', args: { path: 'a.md' } },
    { type: 'tool', ts: at(6_000), callId: 'c2', name: 'bash', args: { command: 'node render.mjs' } },
    { type: 'tool_done', ts: at(36_000), callId: 'c2', success: true, durationMs: 30_000 },
    { type: 'tool', ts: at(37_000), callId: 'c3', name: 'read_bash', args: { shellId: '12' } },
    { type: 'error', ts: at(38_000), message: 'quota' },
  ];
  const tree = buildTree(job, events);
  assert.equal(tree.job.totalMs, 600_000);
  assert.equal(tree.steps[0].durationMs, 4_000);
  assert.deepEqual(tree.steps[0].calls.map((c) => c.name), ['view']);
  assert.deepEqual(tree.steps[2].calls.map((c) => [c.name, c.durationMs, c.success]), [['bash', 30_000, true], ['read_bash', null, null]]);
  assert.equal(tree.steps[1].skipped, true);
  const md = toMarkdown(tree);
  assert.ok(md.includes('Conception — sautée'));
  assert.ok(md.includes('`node render.mjs`'));
  assert.ok(md.includes('en cours'));
  assert.ok(md.includes('Erreur : quota'));
});

test('l’API répond aux cas d’erreur sans lancer de worker', async () => {
  const app = createApp({ startJob: () => assert.fail('ne doit pas être appelé'), token: () => '', skillDir: null, jobsDir: tmpdir() });
  const form = (fields) => {
    const body = new FormData();
    for (const [k, v] of Object.entries(fields)) body.append(k, v);
    return { method: 'POST', body };
  };
  const png = new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' });

  assert.equal((await app.request('/api/wake/styles')).status, 200);
  assert.equal((await app.request('/api/wake/jobs', form({ image: png, style: 'inconnu' }))).status, 400);
  assert.equal((await app.request('/api/wake/jobs', form({ style: STYLES[0].slug }))).status, 400);
  const gif = new File([new Uint8Array([1])], 'a.gif', { type: 'image/gif' });
  assert.equal((await app.request('/api/wake/jobs', form({ image: gif, style: STYLES[0].slug }))).status, 400);
  assert.equal((await app.request('/api/wake/jobs', form({ image: png, style: STYLES[0].slug }))).status, 503);
  assert.equal((await app.request('/api/wake/jobs/pas-un-id')).status, 404);
  assert.equal((await app.request('/api/wake/jobs/pas-un-id/video')).status, 404);
});

test('la consigne est transmise au worker et intégrée au prompt, bornée à 1500 caractères', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-api-'));
  let launched = null;
  try {
    const app = createApp({
      startJob: (opts) => { launched = opts; },
      token: () => 'jeton-test',
      skillDir,
      jobsDir: dir,
    });
    const post = (prompt) => {
      const body = new FormData();
      body.append('image', new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' }));
      body.append('style', STYLES[0].slug);
      if (prompt !== undefined) body.append('prompt', prompt);
      return app.request('/api/wake/jobs', { method: 'POST', body });
    };

    assert.equal((await post('x'.repeat(1501))).status, 400);
    assert.equal(launched, null, 'pas de lancement si la consigne est trop longue');

    assert.equal((await post('  la pluie tombe  ')).status, 202);
    assert.equal(launched.prompt, 'la pluie tombe');
    await launched.onEnd(false, 'fin');
    assert.equal((await post()).status, 202);
    assert.equal(launched.prompt, '', 'consigne absente = chaîne vide');
    await launched.onEnd(false, 'fin');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('la consigne atteint l’environnement du worker et le prompt agent', () => {
  const env = workerEnv({ jobDir: '/j', skillDir: '/s', sourcePath: '/src', style: STYLES[0], prompt: 'un chat', timeoutMs: 1000 });
  assert.equal(env.WAKE_USER_PROMPT, 'un chat');
  const withConsigne = buildPrompt({ jobDir: '/j', skillDir: '/s', sourcePath: '/src', style: STYLES[0], userPrompt: 'un chat' });
  assert.match(withConsigne, /Consigne de l'utilisateur[^\n]*« un chat »/);
  const sans = buildPrompt({ jobDir: '/j', skillDir: '/s', sourcePath: '/src', style: STYLES[0] });
  assert.doesNotMatch(sans, /Consigne de l'utilisateur/);
});

test('sans style : le job est lancé sans direction artistique, avec la consigne seule', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-api-'));
  let launched = null;
  try {
    const app = createApp({
      startJob: (opts) => { launched = opts; },
      token: () => 'jeton-test',
      skillDir,
      jobsDir: dir,
    });
    const body = new FormData();
    body.append('image', new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' }));
    body.append('prompt', 'Make this logo move, a 5-second loop');
    const response = await app.request('/api/wake/jobs', { method: 'POST', body });
    assert.equal(response.status, 202);
    assert.equal((await response.json()).style, null);
    assert.equal(launched.style, null);
    await launched.onEnd(false, 'fin');

    const prompt = buildPrompt({ jobDir: '/j', skillDir: '/s', sourcePath: '/src', style: launched.style, userPrompt: launched.prompt });
    assert.doesNotMatch(prompt, /Style demandé/);
    assert.match(prompt, /Aucun style demandé/);
    assert.match(prompt, /« Make this logo move, a 5-second loop »/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sans consigne ni style, le prompt demande une animation sobre et fidèle', () => {
  const prompt = buildPrompt({ jobDir: '/j', skillDir: '/s', sourcePath: '/src', style: null });
  assert.match(prompt, /Aucun style demandé/);
  assert.match(prompt, /Aucune consigne/);
  assert.doesNotMatch(prompt, /Consigne de l'utilisateur/);
});

test('le prompt interdit de changer le consentement et impose de signaler un modèle manquant', () => {
  const prompt = buildPrompt({ jobDir: '/j', skillDir: '/s', sourcePath: '/src', style: null });
  assert.match(prompt, /ne modifie jamais le consentement/);
  assert.doesNotMatch(prompt, /models\.py consent no/);
  assert.match(prompt, /dis-le explicitement dans ta réponse finale/);
});

test('le prompt impose la chaîne complète : références, projet, DIRECTOR.md, boucle, encodage et QA, vision', () => {
  const prompt = buildPrompt({ jobDir: '/j', skillDir: '/s', sourcePath: '/src', style: null });
  assert.match(prompt, /references\/taste\.md/);
  assert.match(prompt, /By image type/);
  assert.match(prompt, /new_project\.py/);
  assert.match(prompt, /DIRECTOR\.md[\s\S]*avant tout code d'animation/);
  assert.match(prompt, /Boucle fermée obligatoire/);
  assert.match(prompt, /reset\.py/);
  assert.match(prompt, /encode\.py/);
  assert.match(prompt, /qa\.py/);
  assert.match(prompt, /je ne peux pas voir les images/);
});

test('avec style mais sans consigne, l’agent écrit son scénario en étapes numérotées', () => {
  const prompt = buildPrompt({ jobDir: '/j', skillDir: '/s', sourcePath: '/src', style: STYLES[0] });
  assert.match(prompt, /### Mouvement/);
  assert.match(prompt, /3 à 5 étapes numérotées/);
  assert.doesNotMatch(prompt, /Consigne de l'utilisateur/);
});

test('l’amélioration impose le format « ### Mouvement » avec des étapes numérotées', () => {
  assert.match(IMPROVE_SYSTEM, /### Mouvement/);
  assert.match(IMPROVE_SYSTEM, /^1\. /m);
  assert.match(IMPROVE_SYSTEM, /ni autre titre/);
});

test('le modèle choisi est transmis au worker, Sonnet 5.5 par défaut, les inconnus sont refusés', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-api-'));
  let launched = null;
  try {
    const app = createApp({
      startJob: (opts) => { launched = opts; },
      token: () => 'jeton-test',
      skillDir,
      jobsDir: dir,
    });
    const post = (model) => {
      const body = new FormData();
      body.append('image', new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' }));
      body.append('style', STYLES[0].slug);
      if (model !== undefined) body.append('model', model);
      return app.request('/api/wake/jobs', { method: 'POST', body });
    };

    assert.equal((await post('gpt-4')).status, 400);
    assert.equal(launched, null, 'pas de lancement pour un modèle inconnu');

    assert.equal((await post('claude-opus-5.5')).status, 202);
    assert.equal(launched.model, 'claude-opus-5.5');
    launched.onEnd(false, 'fin');
    assert.equal((await post()).status, 202);
    assert.equal(launched.model, DEFAULT_MODEL);
    launched.onEnd(false, 'fin');

    assert.equal(workerEnv({ jobDir: '/j', skillDir: '/s', sourcePath: '/src', style: STYLES[0], model: 'claude-haiku-5.5', timeoutMs: 1000 }).WAKE_MODEL, 'claude-haiku-5.5');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('les trois modèles proposés sont Haiku, Sonnet et Opus 5.5', () => {
  assert.deepEqual(MODELS.map((m) => m.id), ['claude-haiku-5.5', 'claude-sonnet-5.5', 'claude-opus-5.5']);
  assert.ok(isKnownModel(DEFAULT_MODEL));
});

test('un échec synchrone au lancement libère le verrou', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-api-'));
  try {
    const app = createApp({
      startJob: () => { throw new Error('lancement impossible'); },
      token: () => 'jeton-test',
      skillDir,
      jobsDir: dir,
    });
    const post = () => {
      const body = new FormData();
      body.append('image', new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' }));
      body.append('style', STYLES[0].slug);
      return app.request('/api/wake/jobs', { method: 'POST', body });
    };
    assert.equal((await post()).status, 500);
    assert.equal((await post()).status, 500, 'le second essai n’est pas bloqué par un 409');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('l’API lance un job, refuse un second job pendant qu’il tourne, puis le libère', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-api-'));
  let launched = null;
  try {
    const app = createApp({
      startJob: (opts) => { launched = opts; },
      token: () => 'jeton-test',
      skillDir,
      jobsDir: dir,
    });
    const post = () => {
      const body = new FormData();
      body.append('image', new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' }));
      body.append('style', STYLES[0].slug);
      return app.request('/api/wake/jobs', { method: 'POST', body });
    };

    const first = await post();
    assert.equal(first.status, 202);
    const job = await first.json();
    assert.match(job.id, /^[0-9a-f-]{36}$/);
    assert.ok(launched, 'startJob appelé');
    assert.equal(launched.token, 'jeton-test');
    assert.equal((await post()).status, 409);

    await launched.onEnd(false, 'échec simulé');
    const status = await app.request(`/api/wake/jobs/${job.id}`);
    assert.equal((await status.json()).status, 'error');
    assert.equal((await post()).status, 202);
    await launched.onEnd(false, 'fin');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

const waitForFile = async (path) => {
  for (let i = 0; i < 100 && !existsSync(path); i++) await new Promise((r) => setTimeout(r, 10));
  return path;
};

test('buildJobStat normalise les usages et calcule la durée des étapes', () => {
  const stat = buildJobStat({
    id: 'j1',
    model: 'claude-haiku-5.5',
    status: 'error',
    createdAt: 1000,
    endedAt: 4000,
    steps: [
      { label: STEPS[0], startedAt: 1000, endedAt: 2500 },
      { label: STEPS[1], startedAt: 2500, endedAt: null },
    ],
    usage: [{ inputTokens: '12', outputTokens: undefined, duration: 'x' }],
  });
  assert.equal(stat.durationMs, 3000);
  assert.equal(stat.steps[0].durationMs, 1500);
  assert.equal(stat.steps[1].durationMs, null);
  assert.deepEqual(stat.usage, [{ model: 'claude-haiku-5.5', inputTokens: 12, outputTokens: 0, apiMs: 0 }]);
});

test('aggregate calcule réussite, coût en fourchette et durées moyennes par modèle', () => {
  const sonnet = 'claude-sonnet-5.5';
  const stats = [
    buildJobStat({
      id: 'a',
      model: sonnet,
      status: 'done',
      createdAt: 1000,
      endedAt: 61000,
      steps: [{ label: STEPS[0], startedAt: 0, endedAt: 10000 }],
      usage: [{ model: sonnet, inputTokens: 1_000_000, outputTokens: 0, duration: 500 }],
    }),
    buildJobStat({ id: 'b', model: sonnet, status: 'error', createdAt: 0, endedAt: 5000, steps: [], usage: [] }),
  ];
  const agg = aggregate(stats);
  assert.equal(agg.totalRuns, 2);
  assert.equal(agg.spread, 0.3);
  const s = agg.models.find((m) => m.id === sonnet);
  assert.equal(s.runs, 2);
  assert.equal(s.done, 1);
  assert.equal(s.failed, 1);
  assert.equal(s.successRate, 0.5);
  near(s.cost.mid, 2 * 0.89);
  near(s.cost.low, 2 * 0.89 * 0.7);
  near(s.cost.high, 2 * 0.89 * 1.3);
  near(s.costPerRun, 0.89);
  assert.equal(s.apiCalls, 1);
  assert.equal(s.averageApiMs, 500);
  assert.equal(s.averageDurationMs, 60000);
  assert.deepEqual(s.steps[0], { label: STEPS[0], averageMs: 10000, count: 1 });
  assert.deepEqual(s.steps[1], { label: STEPS[1], averageMs: null, count: 0 });
  const haiku = agg.models.find((m) => m.id === 'claude-haiku-5.5');
  assert.equal(haiku.runs, 0);
  assert.equal(haiku.successRate, null);
  assert.equal(haiku.cost.mid, 0);
});

test('aggregate chiffre un usage dont le nom de modèle renvoyé n’est pas au tarif', () => {
  const sonnet = 'claude-sonnet-5.5';
  const stats = [
    buildJobStat({
      id: 'c',
      model: sonnet,
      status: 'done',
      createdAt: 0,
      endedAt: 1000,
      steps: [],
      usage: [
        { model: 'claude-sonnet-5', inputTokens: 1_000_000, outputTokens: 0, duration: 1 },
        { model: 'claude-haiku-5.5', inputTokens: 1_000_000, outputTokens: 0, duration: 1 },
      ],
    }),
  ];
  const s = aggregate(stats).models.find((m) => m.id === sonnet);
  near(s.cost.mid, 2 * 0.89 + 0.1 * 0.89);
});

test('readJobStats lit les stats.json et ignore les dossiers sans stats valides', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-stats-'));
  try {
    const good = join(dir, 'job-ok');
    mkdirSync(good);
    await writeJobStat(good, buildJobStat({ id: 'job-ok', model: DEFAULT_MODEL, status: 'done', createdAt: 0, endedAt: 1, steps: [], usage: [] }));
    const broken = join(dir, 'job-casse');
    mkdirSync(broken);
    writeFileSync(join(broken, STATS_FILE), '{pas du json');
    mkdirSync(join(dir, 'job-sans-stats'));
    writeFileSync(join(dir, 'fichier.txt'), 'x');
    assert.deepEqual((await readJobStats(dir)).map((s) => s.id), ['job-ok']);
    assert.deepEqual(await readJobStats(join(dir, 'absent')), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('la fin d’un job écrit stats.json avec son modèle, ses usages et ses étapes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-api-'));
  let launched = null;
  try {
    const app = createApp({ startJob: (opts) => { launched = opts; }, token: () => 'jeton-test', skillDir, jobsDir: dir, convertWebp: fakeConvert });
    const body = new FormData();
    body.append('image', new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' }));
    body.append('style', STYLES[0].slug);
    body.append('model', 'claude-opus-5.5');
    const job = await (await app.request('/api/wake/jobs', { method: 'POST', body })).json();
    launched.onEvent({ type: 'usage', data: { model: 'claude-opus-5.5', inputTokens: 2000, outputTokens: 500, duration: 900 } });
    writeFileSync(join(dir, job.id, 'out', 'animated.mp4'), 'mp4-contenu');
    await launched.onEnd(true, 'fin');
    const stat = JSON.parse(readFileSync(await waitForFile(join(dir, job.id, STATS_FILE)), 'utf8'));
    assert.equal(stat.id, job.id);
    assert.equal(stat.status, 'done');
    assert.equal(stat.model, 'claude-opus-5.5');
    assert.deepEqual(stat.usage, [{ model: 'claude-opus-5.5', inputTokens: 2000, outputTokens: 500, apiMs: 900 }]);
    assert.equal(stat.steps.length, STEPS.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('une génération produit un WebP animé téléchargeable et un package ZIP WebP + MP4', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-package-'));
  let launched = null;
  try {
    const app = createApp({ startJob: (opts) => { launched = opts; }, token: () => 'jeton-test', skillDir, jobsDir: dir, convertWebp: fakeConvert });
    const body = new FormData();
    body.append('image', new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' }));
    const job = await (await app.request('/api/wake/jobs', { method: 'POST', body })).json();
    writeFileSync(join(dir, job.id, 'out', 'animated.mp4'), 'mp4-contenu');
    assert.equal((await app.request(`/api/wake/jobs/${job.id}/package`, { method: 'POST' })).status, 409, 'pas de package avant la fin');
    await launched.onEnd(true, 'fin');

    const fini = await (await app.request(`/api/wake/jobs/${job.id}`)).json();
    assert.equal(fini.status, 'done');
    assert.equal(fini.hasWebp, true);
    const webp = await app.request(`/api/wake/jobs/${job.id}/webp?download=1`);
    assert.equal(webp.status, 200);
    assert.equal(webp.headers.get('Content-Type'), 'image/webp');
    assert.match(webp.headers.get('Content-Disposition'), /filename="wake-sans-style-[0-9a-f]{8}\.webp"$/);

    assert.equal((await app.request(`/api/wake/jobs/${job.id}/package`)).status, 404, 'pas de package tant qu’il n’est pas demandé');
    assert.equal((await app.request(`/api/wake/jobs/${job.id}/package`, { method: 'POST' })).status, 202);
    await attendre(async () => (await (await app.request(`/api/wake/jobs/${job.id}`)).json()).package?.status === 'done');
    const zip = await app.request(`/api/wake/jobs/${job.id}/package?download=1`);
    assert.equal(zip.status, 200);
    const octets = Buffer.from(await zip.arrayBuffer());
    assert.equal(octets.readUInt32LE(0), 0x04034b50);
    assert.ok(octets.includes(Buffer.from('mp4-contenu')));
    assert.ok(octets.includes(Buffer.from('.webp')) && octets.includes(Buffer.from('.mp4')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un échec de conversion WebP passe la génération en erreur, sans WebP', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-webp-fail-'));
  let launched = null;
  try {
    const app = createApp({
      startJob: (opts) => { launched = opts; },
      token: () => 'jeton-test',
      skillDir,
      jobsDir: dir,
      convertWebp: async () => { throw new Error('ffmpeg absent'); },
    });
    const body = new FormData();
    body.append('image', new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' }));
    const job = await (await app.request('/api/wake/jobs', { method: 'POST', body })).json();
    writeFileSync(join(dir, job.id, 'out', 'animated.mp4'), 'mp4-contenu');
    await launched.onEnd(true, 'fin');

    const echec = await (await app.request(`/api/wake/jobs/${job.id}`)).json();
    assert.equal(echec.status, 'error');
    assert.equal(echec.error, 'Conversion WebP impossible : ffmpeg absent');
    assert.equal(echec.hasWebp, false);
    assert.equal((await app.request(`/api/wake/jobs/${job.id}/webp`)).status, 404);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('les quotas du compte sont lus via le SDK avec le jeton et ramenés à une liste lisible', async () => {
  const appels = [];
  const fauxClient = {
    start: async () => {},
    stop: async () => {},
    rpc: {
      account: {
        getQuota: async (params) => {
          appels.push(params);
          return {
            quotaSnapshots: {
              premium_interactions: { isUnlimitedEntitlement: false, entitlementRequests: 300, usedRequests: 120, usageAllowedWithExhaustedQuota: true, remainingPercentage: 60, overage: 0, overageAllowedWithExhaustedQuota: false, resetDate: '2026-12-01T00:00:00Z' },
              chat: { isUnlimitedEntitlement: true, entitlementRequests: -1, usedRequests: 0, usageAllowedWithExhaustedQuota: true, remainingPercentage: 100, overage: 0, overageAllowedWithExhaustedQuota: false },
              completions: undefined,
            },
          };
        },
      },
    },
  };
  const quotas = await readAccountQuota('jeton-test', { createClient: () => fauxClient });
  assert.deepEqual(appels, [{ gitHubToken: 'jeton-test' }]);
  assert.equal(quotas.length, 2);
  assert.equal(quotas[0].label, 'Requêtes premium');
  assert.equal(quotas[0].remainingPercent, 60);
  assert.equal(quotas[0].resetDate, '2026-12-01T00:00:00Z');
  assert.equal(quotas[1].unlimited, true);
  await assert.rejects(readAccountQuota('', { createClient: () => fauxClient }), /Jeton GitHub absent/);
});

test('les statistiques admin incluent les quotas du compte, et une erreur de quota ne les bloque pas', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-admin-quota-'));
  const previous = process.env.STUDIO_ADMINS;
  try {
    process.env.STUDIO_ADMINS = 'bob';
    const user = { login: 'bob' };
    const ok = createApp({ startJob: () => assert.fail('ne doit pas être appelé'), token: () => 'jeton-test', skillDir: null, jobsDir: dir, currentUser: async () => user, quota: async () => [{ key: 'chat', label: 'Chat' }] });
    assert.deepEqual((await (await ok.request('/api/wake/admin/stats')).json()).account, { quotas: [{ key: 'chat', label: 'Chat' }] });
    const ko = createApp({ startJob: () => assert.fail('ne doit pas être appelé'), token: () => 'jeton-test', skillDir: null, jobsDir: dir, currentUser: async () => user, quota: async () => { throw new Error('401 expiré'); } });
    const res = await ko.request('/api/wake/admin/stats');
    assert.equal(res.status, 200);
    const stats = await res.json();
    assert.equal(stats.account.error, '401 expiré');
    assert.equal(stats.totalRuns, 0);
  } finally {
    if (previous === undefined) delete process.env.STUDIO_ADMINS;
    else process.env.STUDIO_ADMINS = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('les statistiques sont réservées aux administrateurs Wake', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-admin-'));
  const previous = process.env.STUDIO_ADMINS;
  try {
    process.env.STUDIO_ADMINS = 'alice, Bob';
    let user;
    const app = createApp({
      startJob: () => assert.fail('ne doit pas être appelé'),
      token: () => '',
      skillDir: null,
      jobsDir: dir,
      currentUser: async () => user,
    });
    assert.equal((await app.request('/api/wake/admin/stats')).status, 401);
    user = { login: 'carol' };
    assert.equal((await app.request('/api/wake/admin/stats')).status, 403);
    user = { login: 'BOB' };
    const res = await app.request('/api/wake/admin/stats');
    assert.equal(res.status, 200);
    const stats = await res.json();
    assert.equal(stats.totalRuns, 0);
    assert.equal(stats.models.length, MODELS.length);
  } finally {
    if (previous === undefined) delete process.env.STUDIO_ADMINS;
    else process.env.STUDIO_ADMINS = previous;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('isAdmin normalise les identifiants et lit STUDIO_ADMINS', () => {
  const env = { STUDIO_ADMINS: ' Alice ,bob,,ÉVE ' };
  assert.equal(isAdmin('ALICE', env), true);
  assert.equal(isAdmin('bob', env), true);
  assert.equal(isAdmin('éve', env), false, 'un login hors ASCII est ignoré');
  assert.equal(isAdmin(undefined, env), false);
  assert.equal(isAdmin('alice', {}), false);
  assert.deepEqual(parseLogins('a,,b'), ['a', 'b']);
});

const postJob = (app, prompt) => {
  const body = new FormData();
  body.append('image', new File([new Uint8Array([1, 2, 3])], 'a.jpg', { type: 'image/jpeg' }));
  body.append('style', STYLES[0].slug);
  if (prompt) body.append('prompt', prompt);
  return app.request('/api/wake/jobs', { method: 'POST', body });
};

test('l’historique liste les générations du compte, les rouvre et permet de les renommer ou supprimer', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-hist-'));
  let launched = null;
  let user = { id: 1, login: 'alice' };
  try {
    const app = createApp({ startJob: (opts) => { launched = opts; }, token: () => 'jeton-test', skillDir, jobsDir: dir, currentUser: async () => user });
    const job = await (await postJob(app, 'la pluie tombe\nsur la ville')).json();
    assert.equal(job.title, 'la pluie tombe');
    assert.match(job.prompt, /^la pluie tombe\r?\nsur la ville$/);

    const list = async () => (await (await app.request('/api/wake/history')).json()).items;
    const [running] = await list();
    assert.equal(running.id, job.id);
    assert.equal(running.status, 'running');
    assert.equal(running.expiresAt, null);
    const del = () => app.request(`/api/wake/history/${job.id}`, { method: 'DELETE' });
    assert.equal((await del()).status, 409, 'pas de suppression pendant la génération');

    user = { id: 2, login: 'bob' };
    assert.deepEqual(await list(), [], 'un autre compte ne voit pas le job');
    assert.equal((await app.request(`/api/wake/jobs/${job.id}`)).status, 404);
    assert.equal((await app.request(`/api/wake/jobs/${job.id}/source`)).status, 404);
    user = undefined;
    assert.equal((await app.request('/api/wake/history')).status, 401);
    user = { id: 1, login: 'alice' };

    await launched.onEnd(false, 'échec simulé');
    const meta = JSON.parse(readFileSync(join(dir, job.id, 'meta.json'), 'utf8'));
    assert.equal(meta.status, 'error');
    assert.equal(meta.owner, '1');
    assert.equal(meta.steps.length, STEPS.length);

    const rename = (title) =>
      app.request(`/api/wake/history/${job.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title }) });
    assert.equal((await rename('  ')).status, 400);
    assert.equal((await rename('x'.repeat(81))).status, 400);
    assert.equal((await rename('Orage')).status, 200);
    assert.equal((await list())[0].title, 'Orage');

    writeFileSync(join(dir, job.id, STATS_FILE), '{}');
    assert.equal((await del()).status, 200);
    assert.deepEqual(await list(), []);
    assert.equal((await app.request(`/api/wake/jobs/${job.id}`)).status, 404);
    assert.ok(existsSync(join(dir, job.id, STATS_FILE)), 'les statistiques survivent à la suppression');
    assert.ok(!existsSync(join(dir, job.id, 'meta.json')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('au démarrage, les jobs sont rechargés du disque et un job interrompu passe en échec', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-reload-'));
  try {
    const save = (id, meta) => {
      mkdirSync(join(dir, id, 'out'), { recursive: true });
      writeFileSync(join(dir, id, 'meta.json'), JSON.stringify({ owner: 'reload', title: 't', style: null, createdAt: Date.now(), endedAt: null, ...meta }));
    };
    const coupe = '0b9c1d2e-3f40-4a51-8b62-7c83d94e5f60';
    const fini = '1b9c1d2e-3f40-4a51-8b62-7c83d94e5f60';
    save(coupe, { status: 'running' });
    save(fini, { status: 'done', endedAt: Date.now(), steps: STEPS.map((label) => ({ label, state: 'done', startedAt: 1, endedAt: 2, log: [] })) });
    writeFileSync(join(dir, fini, 'out', 'animated.mp4'), 'mp4');

    const app = createApp({ startJob: () => assert.fail('ne doit pas être appelé'), token: () => '', skillDir: null, jobsDir: dir, currentUser: async () => ({ id: 'reload' }) });
    const interrompu = await (await app.request(`/api/wake/jobs/${coupe}`)).json();
    assert.equal(interrompu.status, 'error');
    assert.match(interrompu.error, /interrompue/);
    assert.equal(interrompu.steps.length, STEPS.length);
    const termine = await (await app.request(`/api/wake/jobs/${fini}`)).json();
    assert.equal(termine.hasVideo, true);
    assert.equal((await app.request(`/api/wake/jobs/${fini}/video`)).status, 200);
    const { items } = await (await app.request('/api/wake/history')).json();
    assert.deepEqual(items.map((i) => i.id).sort(), [coupe, fini]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('l’export des logs d’un job donne l’arborescence en Markdown et le journal complet en JSON, au propriétaire seulement', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-logs-'));
  try {
    const id = '2b9c1d2e-3f40-4a51-8b62-7c83d94e5f60';
    const t0 = Date.now() - 60_000;
    mkdirSync(join(dir, id, 'out'), { recursive: true });
    const steps = STEPS.map((label, i) => ({ label, state: 'done', skipped: i === 1, startedAt: i === 0 ? t0 : null, endedAt: i === 0 ? t0 + 60_000 : null, log: [] }));
    writeFileSync(join(dir, id, 'meta.json'), JSON.stringify({ owner: 'logs', title: 'Export', style: null, status: 'done', createdAt: t0, endedAt: t0 + 60_000, steps }));
    const events = [
      { type: 'tool', ts: new Date(t0 + 1_000).toISOString(), callId: 'c1', name: 'bash', args: { command: 'node render.mjs' } },
      { type: 'tool_done', ts: new Date(t0 + 6_000).toISOString(), callId: 'c1', success: true, durationMs: 5_000 },
    ];
    writeFileSync(join(dir, id, 'events.jsonl'), `${events.map((e) => JSON.stringify(e)).join('\n')}\n`);

    const app = createApp({ startJob: () => assert.fail('ne doit pas être appelé'), token: () => '', skillDir: null, jobsDir: dir, currentUser: async () => ({ id: 'logs' }) });
    const md = await app.request(`/api/wake/jobs/${id}/logs?format=md`);
    assert.equal(md.status, 200);
    const texte = await md.text();
    assert.match(texte, /`node render\.mjs`/);
    assert.ok(texte.includes(`${STEPS[1]} — sautée`));
    const json = await (await app.request(`/api/wake/jobs/${id}/logs`)).json();
    assert.equal(json.events.length, 2);
    assert.equal(json.steps[0].calls[0].durationMs, 5_000);
    const autre = createApp({ startJob: () => assert.fail('ne doit pas être appelé'), token: () => '', skillDir: null, jobsDir: dir, currentUser: async () => ({ id: 'autre' }) });
    assert.equal((await autre.request(`/api/wake/jobs/${id}/logs`)).status, 404);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('une génération finie depuis plus de 7 jours disparaît de l’historique', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-expire-'));
  let launched = null;
  try {
    const app = createApp({ startJob: (opts) => { launched = opts; }, token: () => 'jeton-test', skillDir, jobsDir: dir, currentUser: async () => ({ id: 7 }) });
    const job = await (await postJob(app)).json();
    await launched.onEnd(false, 'fin');
    assert.equal(listJobs('7').length, 1);
    assert.equal(listJobs('7', Date.now() + RETENTION_MS + 60_000).length, 0);
    assert.ok(!existsSync(join(dir, job.id, 'meta.json')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('une image de 6000 px est réduite à 2560 px au plus avant le job, sans erreur', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-big-'));
  const image = join(dir, 'grande.png');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=6000x3000', '-frames:v', '1', image]);
  let launched = null;
  try {
    const app = creerAppReelle({ startJob: (opts) => { launched = opts; }, token: () => 'jeton-test', skillDir, jobsDir: dir });
    const body = new FormData();
    body.append('image', new File([readFileSync(image)], 'grande.png', { type: 'image/png' }));
    body.append('style', STYLES[0].slug);
    const res = await app.request('/api/wake/jobs', { method: 'POST', body });
    assert.equal(res.status, 202);
    const job = await res.json();
    const [largeur, hauteur] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', join(dir, job.id, 'source.png')])
      .toString().trim().split('x').map(Number);
    assert.equal(largeur, 2560);
    assert.equal(hauteur, 1280, 'le rapport largeur/hauteur est conservé');
    await launched.onEnd(false, 'fin');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un fichier qui n’est pas une image est refusé en 400 et ne crée aucun job', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-bad-'));
  let launched = null;
  try {
    const app = creerAppReelle({ startJob: (opts) => { launched = opts; }, token: () => 'jeton-test', skillDir, jobsDir: dir });
    const body = new FormData();
    body.append('image', new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' }));
    body.append('style', STYLES[0].slug);
    const res = await app.request('/api/wake/jobs', { method: 'POST', body });
    assert.equal(res.status, 400);
    assert.equal(launched, null);
    assert.deepEqual(readdirSync(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('une vidéo est acceptée jusqu’à 240 s, en MP4 avec une piste vidéo, et refusée sinon', () => {
  const mp4 = { format: 'mov,mp4,m4a,3gp,3g2,mj2', duration: 240, width: 1920, height: 1080, hasVideo: true };
  assert.equal(checkVideo(mp4), null);
  assert.match(checkVideo({ ...mp4, duration: 240.5 }), /240 s/);
  assert.match(checkVideo({ ...mp4, format: 'matroska,webm' }), /MP4/);
  assert.match(checkVideo({ ...mp4, hasVideo: false }), /piste vidéo/);
});

test('le prompt vidéo fixe la durée exacte, interdit de générer le son et cale le film sur l’analyse', () => {
  const prompt = buildVideoPrompt({
    jobDir: 'J', skillDir: 'M', sourcePath: 'S.mp4', analysisPath: 'A.json', outputPath: 'O.mp4',
    approach: 'hybride', userPrompt: '', info: { duration: 12.5, width: 1280, height: 720, fps: 30 }, deadline: '2026-11-19T16:00:00.000Z',
  });
  assert.ok(prompt.includes('2026-11-19T16:00:00.000Z'));
  assert.ok(prompt.includes('un seul brouillon'));
  assert.ok(prompt.includes('12.50 s'));
  assert.ok(prompt.includes('copiée dans la sortie sans modification'));
  assert.ok(prompt.includes('rends SANS l’option --audio'));
  assert.ok(prompt.includes('Approche « hybride »'));
  assert.ok(prompt.includes('O.mp4'));
  assert.ok(prompt.includes('« cuts »'));
  assert.ok(prompt.includes('initial_wait'));
  assert.ok(prompt.includes('read_bash'));
});

test('le remux garde le son d’origine à l’identique, et le contrôle refuse une durée ou un son différent', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-video-'));
  try {
    const source = join(dir, 'source.mp4');
    const picture = join(dir, 'picture.mp4');
    const court = join(dir, 'court.mp4');
    const autreSon = join(dir, 'autre-son.mp4');
    const sortie = join(dir, 'out.mp4');
    const ff = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
    ff(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-c:a', 'aac', source]);
    ff(['-f', 'lavfi', '-i', 'color=c=red:size=320x240:rate=25:duration=2', '-c:v', 'libx264', '-an', picture]);
    ff(['-f', 'lavfi', '-i', 'color=c=red:size=320x240:rate=25:duration=1', '-c:v', 'libx264', '-an', court]);
    ff(['-f', 'lavfi', '-i', 'color=c=red:size=320x240:rate=25:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=2', '-c:v', 'libx264', '-c:a', 'aac', autreSon]);

    await remuxAudio(picture, source, sortie, { hasAudio: true });
    assert.equal(await verifyMaxxed(source, sortie), null);
    assert.match(await verifyMaxxed(source, court), /Durée/);
    // Vidéo plus courte que le son : le conteneur dure autant que le son, mais la piste vidéo doit être refusée.
    const courtAvecSon = join(dir, 'court-avec-son.mp4');
    await remuxAudio(court, source, courtAvecSon, { hasAudio: true });
    assert.match(await verifyMaxxed(source, courtAvecSon), /Durée/);
    assert.match(await verifyMaxxed(source, autreSon), /son/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un rendu interrompu (MP4 sans atome moov) n’est pas une sortie complète, un MP4 entier l’est', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-video-'));
  try {
    const complet = join(dir, 'complet.mp4');
    const coupe = join(dir, 'coupe.mp4');
    const faux = join(dir, 'faux.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=25:duration=2', '-c:v', 'libx264', '-an', complet]);
    const octets = readFileSync(complet);
    writeFileSync(coupe, octets.subarray(0, Math.floor(octets.length * 0.6)));
    writeFileSync(faux, 'mp4-contenu');
    assert.equal(await outputIsComplete(complet), true);
    assert.equal(await outputIsComplete(coupe), false);
    assert.equal(await outputIsComplete(faux), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('l’API vidéo refuse un non-MP4 ou une vidéo trop longue sans lancer de worker, puis la vidéo maxxée remplace le rendu', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wake-api-video-'));
  try {
    let launched = null;
    let info = null;
    const app = creerAppReelle({
      startJob: (opts) => { launched = opts; },
      token: () => 'jeton-test',
      skillDir: null,
      motionDir: '/skills/motionmaxxing',
      jobsDir: dir,
      probe: async () => info,
      analyze: async (_source, out) => writeFileSync(out, '{}'),
      remux: async (_picture, _source, output) => writeFileSync(output, 'mp4'),
      verify: async () => null,
    });
    const envoi = (file) => {
      const body = new FormData();
      body.append('video', file);
      body.append('approach', 'hybride');
      return app.request('/api/wake/video-jobs', { method: 'POST', body });
    };
    const mp4 = (nom = 'clip.mp4') => new File([new Uint8Array([1, 2, 3])], nom, { type: 'video/mp4' });

    assert.equal((await envoi(new File(['x'], 'a.png', { type: 'image/png' }))).status, 400);
    info = { format: 'mov,mp4', duration: 241, width: 1280, height: 720, hasVideo: true, audioCodec: 'aac', fps: 30 };
    const trop = await envoi(mp4());
    assert.equal(trop.status, 400);
    assert.match((await trop.json()).error, /240 s/);
    assert.equal(launched, null);
    assert.deepEqual(readdirSync(dir), []);

    info = { format: 'mov,mp4', duration: 12, width: 1280, height: 720, hasVideo: true, audioCodec: 'aac', fps: 30 };
    const res = await envoi(mp4());
    assert.equal(res.status, 202);
    const job = await res.json();
    assert.equal(job.kind, 'video');
    assert.equal(job.approach, 'hybride');
    assert.equal(launched.mode, 'video');
    assert.equal(launched.skillDir, '/skills/motionmaxxing');
    assert.equal(launched.timeoutMs, VIDEO_TIMEOUT_MS);
    assert.ok(launched.outputPath.endsWith('picture.mp4'));

    await launched.onEnd(true, null);
    const fini = await (await app.request(`/api/wake/jobs/${job.id}`)).json();
    assert.equal(fini.status, 'done');
    assert.equal(fini.hasVideo, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('un worker arrêté sans erreur explique son code, son signal et sa dernière ligne de stderr', () => {
  assert.match(describeExit(null, 'SIGKILL', ''), /signal SIGKILL/);
  assert.match(describeExit(1, null, 'trace\nError: boum\n'), /code 1.*boum/);
});

test('une erreur de session du SDK (quota) remplace le message générique, sans erreur on garde le générique', () => {
  const generique = 'Session terminée avant la fin du rendu vidéo.';
  assert.match(describeSessionError('You have exceeded your monthly quota', generique), /service Copilot.*monthly quota/);
  assert.equal(describeSessionError(null, generique), generique);
  assert.equal(describeSessionError('   ', generique), generique);
});

