import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { HttpError } from './validate.mjs';
import { readTrace } from './trace.mjs';
import { buildJournal, pageUrlAtEnd } from './journal.mjs';

const RUN_TIMEOUT_MS = 15 * 60_000;
const LOGIN_WAIT_MS = 10 * 60_000;
const MAX_LOG = 20_000;
const VIEWPORT = { width: 1280, height: 720 };
const TERMINAL = new Set(['done', 'failed', 'cancelled']);
// Ex. /login, /fr/connexion, /auth/callback ; pas /author.
const LOGIN_PATH = /(^|[/_.-])(log-?in|log-?on|sign-?in|connexion|auth|sso)(?=$|[/_.-])/i;
const CLI_RELATIVE = path.join('node_modules', '@playwright', 'test', 'cli.js');

const clean = (s) => String(s ?? '').replace(/\x1b\[[0-9;]*m/g, '').slice(0, 500);

function titlesOf(report) {
  const out = [];
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) out.push(spec.title);
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report?.suites ?? []) walk(suite);
  return out;
}

// Résultat final de chaque test, dans l'ordre d'exécution, avec le chemin de son trace.zip.
function resultsOf(report, dir) {
  const out = [];
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const r = test.results?.at(-1);
        if (!r) continue;
        const trace = r.attachments?.find((a) => a.name === 'trace' && a.path);
        out.push({
          title: spec.title,
          status: r.status,
          error: clean(r.error?.message ?? r.errors?.[0]?.message),
          trace: trace ? path.resolve(dir, trace.path) : null,
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report?.suites ?? []) walk(suite);
  return out;
}

async function exists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

export class RunManager {
  constructor({ root }) {
    this.root = root;
    this.runs = new Map();
  }

  statePath(baseUrl) {
    const host = new URL(baseUrl).host.replace(/[^\w.-]/g, '_');
    return path.join(this.root, '.state', `${host}.json`);
  }

  activeRun() {
    return [...this.runs.values()].find((r) => !TERMINAL.has(r.status)) ?? null;
  }

  get(id) {
    const run = this.runs.get(id);
    if (!run) throw new HttpError(404, 'Test introuvable.');
    return run;
  }

  view(run) {
    return {
      id: run.id,
      status: run.status,
      message: run.message,
      loginUrl: run.loginUrl,
      titles: run.titles,
      log: run.log.slice(-4000),
    };
  }

  start({ tests, baseUrl, tourId, token, uploadOrigin }) {
    if (this.activeRun()) throw new HttpError(409, 'Un test est déjà en cours sur cet ordinateur.');
    const id = randomBytes(8).toString('hex');
    const run = {
      id,
      dir: path.join(this.root, '.runs', id),
      status: 'queued',
      message: 'En file d’attente…',
      loginUrl: null,
      titles: [],
      log: '',
      startedAt: Date.now(),
      input: { tests, baseUrl, tourId, token, uploadOrigin },
      loggedIn: false,
      cancelled: false,
      child: null,
      browser: null,
      context: null,
      timer: null,
    };
    this.runs.set(id, run);
    this.execute(run);
    return run;
  }

  set(run, status, message) {
    if (run.cancelled || TERMINAL.has(run.status)) return false;
    run.status = status;
    if (message) run.message = message;
    return true;
  }

  async execute(run) {
    try {
      await this.prepare(run);
      if (!this.set(run, 'listing', 'Je repère les tests…')) return;
      await this.runCli(run, ['--list']);
      const report = await this.readReport(run);
      if (!report) return this.fail(run, clean(run.log.slice(-500)) || 'Impossible de lire les tests.');
      run.titles = titlesOf(report);
      if (!run.titles.length) return this.fail(run, 'Aucun test trouvé dans les fichiers .ts.');
      await this.attempt(run);
    } catch (err) {
      await this.fail(run, clean(err.message));
    }
  }

  async prepare(run) {
    const testsDir = path.join(run.dir, 'tests');
    await fs.mkdir(testsDir, { recursive: true });
    for (const t of run.input.tests) await fs.writeFile(path.join(testsDir, t.name), t.content);
    await this.writeConfig(run);
  }

  async writeConfig(run) {
    const state = this.statePath(run.input.baseUrl);
    const use = {
      baseURL: run.input.baseUrl,
      trace: 'on',
      actionTimeout: 15_000,
      navigationTimeout: 30_000,
      viewport: VIEWPORT,
      ...((await exists(state)) ? { storageState: state } : {}),
    };
    const config = {
      testDir: './tests',
      testMatch: '**/*.ts',
      outputDir: './out',
      workers: 1,
      fullyParallel: false,
      maxFailures: 1,
      retries: 0,
      timeout: 120_000,
      reporter: [['json', { outputFile: path.join(run.dir, 'report.json') }]],
      use,
    };
    await fs.writeFile(path.join(run.dir, 'playwright.config.mjs'), `export default ${JSON.stringify(config, null, 2)}\n`);
  }

  async attempt(run) {
    if (!this.set(run, 'running', 'Je lance le test…')) return;
    await this.runCli(run, []);
    const report = await this.readReport(run);
    if (run.cancelled) return;
    const results = resultsOf(report, run.dir);
    if (!results.length) return this.fail(run, clean(run.log.slice(-500)) || 'Le test n’a pas pu démarrer.');

    const failed = results.find((r) => r.status !== 'passed' && r.status !== 'skipped');
    if (failed) {
      const url = failed.trace ? await this.urlAtEnd(failed.trace, run.input.baseUrl) : null;
      if (url && LOGIN_PATH.test(new URL(url).pathname)) {
        if (!run.loggedIn) return this.needLogin(run, url);
        return this.fail(run, 'Session expirée : la page de connexion s’affiche encore. Reconnectez-vous.');
      }
      return this.fail(run, failed.error || `Le test « ${failed.title} » a échoué.`);
    }

    const traces = [];
    for (const r of results) if (r.trace) traces.push(readTrace(new Uint8Array(await fs.readFile(r.trace))));
    await this.upload(run, traces);
  }

  async urlAtEnd(traceFile, baseUrl) {
    try {
      return pageUrlAtEnd(readTrace(new Uint8Array(await fs.readFile(traceFile))), baseUrl);
    } catch {
      return null;
    }
  }

  async upload(run, traces) {
    if (!this.set(run, 'uploading', 'J’envoie le parcours à Studio…')) return;
    let built;
    try {
      built = buildJournal({ traces, baseUrl: run.input.baseUrl, startedAt: run.startedAt ?? Date.now() });
    } catch (err) {
      return this.fail(run, clean(err.message));
    }
    const form = new FormData();
    form.append('journal', JSON.stringify(built.journal));
    for (const [name, bytes] of built.files) form.append(name, new Blob([bytes], { type: 'image/jpeg' }), name);
    const url = `${run.input.uploadOrigin}/ext/tours/${encodeURIComponent(run.input.tourId)}`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${run.input.token}` },
      body: form,
    });
    if (!res.ok) return this.fail(run, `Studio a refusé l’envoi (${res.status}).`);
    await this.finish(run, 'done', 'Parcours envoyé à Studio.');
  }

  needLogin(run, url) {
    this.set(run, 'login-required', 'Connexion nécessaire : ouvrez la page, connectez-vous, puis continuez.');
    run.loginUrl = url;
    run.timer = setTimeout(() => this.cancel(run.id).catch(() => {}), LOGIN_WAIT_MS);
  }

  async openLogin(id) {
    const run = this.get(id);
    if (run.status !== 'login-required') throw new HttpError(409, 'Aucune connexion à ouvrir.');
    clearTimeout(run.timer);
    run.browser = await chromium.launch({ headless: false });
    run.context = await run.browser.newContext({ viewport: VIEWPORT });
    const page = await run.context.newPage();
    await page.goto(run.loginUrl).catch(() => {});
    this.set(run, 'login-open', 'Connectez-vous dans la fenêtre ouverte, puis cliquez sur « Continuer ».');
    run.timer = setTimeout(() => this.cancel(run.id).catch(() => {}), LOGIN_WAIT_MS);
    return this.view(run);
  }

  async continueRun(id) {
    const run = this.get(id);
    if (run.status !== 'login-open') throw new HttpError(409, 'Aucune connexion en cours.');
    clearTimeout(run.timer);
    try {
      await run.context.storageState({ path: this.statePath(run.input.baseUrl) });
    } catch {
      return this.fail(run, 'La fenêtre de connexion a été fermée avant la fin de la connexion.');
    }
    await run.browser.close().catch(() => {});
    run.browser = null;
    run.context = null;
    run.loggedIn = true;
    await this.writeConfig(run);
    this.attempt(run).catch((err) => this.fail(run, clean(err.message)));
    return this.view(run);
  }

  runCli(run, extra) {
    return new Promise((resolve, reject) => {
      fs.rm(path.join(run.dir, 'report.json'), { force: true })
        .then(() => {
          const cli = path.join(this.root, CLI_RELATIVE);
          const child = spawn(process.execPath, [cli, 'test', '-c', 'playwright.config.mjs', ...extra], {
            cwd: run.dir,
            env: { ...process.env, PLAYWRIGHT_HTML_OPEN: 'never', FORCE_COLOR: '0', CI: '1' },
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
          });
          run.child = child;
          const timer = setTimeout(() => child.kill(), RUN_TIMEOUT_MS);
          const onData = (d) => {
            run.log = (run.log + d).slice(-MAX_LOG);
          };
          child.stdout.on('data', onData);
          child.stderr.on('data', onData);
          child.on('error', reject);
          child.on('close', () => {
            clearTimeout(timer);
            run.child = null;
            resolve();
          });
        })
        .catch(reject);
    });
  }

  async readReport(run) {
    try {
      return JSON.parse(await fs.readFile(path.join(run.dir, 'report.json'), 'utf8'));
    } catch {
      return null;
    }
  }

  async finish(run, status, message) {
    if (TERMINAL.has(run.status)) return;
    clearTimeout(run.timer);
    run.status = status;
    run.message = message;
    run.input = null;
    run.loginUrl = null;
    await fs.rm(run.dir, { recursive: true, force: true }).catch(() => {});
  }

  fail(run, message) {
    return this.finish(run, 'failed', message || 'Le test a échoué.');
  }

  async cancel(id) {
    const run = this.get(id);
    if (TERMINAL.has(run.status)) return this.view(run);
    run.cancelled = true;
    run.child?.kill();
    await run.browser?.close().catch(() => {});
    await this.finish(run, 'cancelled', 'Test annulé.');
    return this.view(run);
  }
}
