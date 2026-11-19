// Statistiques de génération : un fichier stats.json par job, lu et agrégé à la demande.
import { readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MODELS } from './models.mjs';
import { STEPS } from './progress.mjs';
import { SPREAD, costEur } from './pricing.mjs';

export const STATS_FILE = 'stats.json';

const finite = (v) => (Number.isFinite(v) ? v : null);
const average = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

// steps : snapshot du tracker ; usage : événements `usage` reçus du worker (un par appel au modèle).
export function buildJobStat({ id, kind = 'image', model, status, createdAt, endedAt, steps, usage }) {
  return {
    id,
    kind,
    model,
    status,
    createdAt,
    endedAt,
    durationMs: endedAt - createdAt,
    steps: steps.map((step) => ({
      label: step.label,
      durationMs: Number.isFinite(step.startedAt) && Number.isFinite(step.endedAt) ? step.endedAt - step.startedAt : null,
    })),
    usage: usage.map((u) => ({
      model: u.model ?? model,
      inputTokens: Number(u.inputTokens) || 0,
      outputTokens: Number(u.outputTokens) || 0,
      apiMs: Number(u.duration) || 0,
    })),
  };
}

export async function writeJobStat(dir, stat) {
  const target = join(dir, STATS_FILE);
  const temp = `${target}.tmp`;
  await writeFile(temp, JSON.stringify(stat));
  await rename(temp, target);
}

export async function readJobStats(jobsDir) {
  const entries = await readdir(jobsDir, { withFileTypes: true }).catch(() => []);
  const stats = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map(async (entry) => {
        try {
          return JSON.parse(await readFile(join(jobsDir, entry.name, STATS_FILE), 'utf8'));
        } catch {
          return null;
        }
      }),
  );
  return stats.filter(Boolean);
}

export function aggregate(stats) {
  const models = MODELS.map(({ id, name }) => {
    const runs = stats.filter((s) => s.model === id);
    const done = runs.filter((s) => s.status === 'done');
    const cost = { low: 0, mid: 0, high: 0 };
    let inputTokens = 0;
    let outputTokens = 0;
    let apiCalls = 0;
    let apiMs = 0;
    for (const run of runs) {
      for (const u of run.usage ?? []) {
        const c = costEur(u.model, u.inputTokens, u.outputTokens, run.model);
        cost.low += c.low;
        cost.mid += c.mid;
        cost.high += c.high;
        inputTokens += u.inputTokens;
        outputTokens += u.outputTokens;
        apiCalls += 1;
        apiMs += u.apiMs;
      }
    }
    return {
      id,
      name,
      runs: runs.length,
      done: done.length,
      failed: runs.length - done.length,
      successRate: runs.length ? done.length / runs.length : null,
      cost,
      costPerRun: runs.length ? cost.mid / runs.length : null,
      inputTokens,
      outputTokens,
      apiCalls,
      averageApiMs: apiCalls ? apiMs / apiCalls : null,
      averageDurationMs: average(done.map((s) => s.durationMs).filter(Number.isFinite)),
      steps: STEPS.map((label) => {
        const values = runs
          .map((run) => run.steps?.find((step) => step.label === label)?.durationMs)
          .filter(Number.isFinite);
        return { label, averageMs: finite(average(values)), count: values.length };
      }),
    };
  });
  return { spread: SPREAD, models, totalRuns: stats.length };
}
