// Journal d'un job (events.jsonl, écrit par le worker) → arborescence Job → étape → appel d'outil, avec durées.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const JOURNAL = 'events.jsonl';
const NOTICE_TYPES = new Set(['error', 'user_input']);

export async function readJournal(jobDir) {
  const text = await readFile(join(jobDir, JOURNAL), 'utf8').catch(() => '');
  return text.split('\n').filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

const detailOf = (name, args) => {
  if (typeof args === 'string') return args;
  if (name === 'bash' || name === 'powershell') return args?.command ?? '';
  if (name === 'read_bash') return `shellId ${args?.shellId ?? ''}`;
  return args?.path ?? JSON.stringify(args ?? {});
};

// Appels d'outils, avec le résultat (succès, durée) rapproché par identifiant d'appel.
export function buildCalls(events) {
  const finished = new Map(events.filter((e) => e.type === 'tool_done').map((e) => [e.callId, e]));
  return events
    .filter((e) => e.type === 'tool')
    .map((e) => {
      const end = finished.get(e.callId);
      return {
        ts: e.ts,
        name: e.name,
        detail: detailOf(e.name, e.args),
        durationMs: end?.durationMs ?? null,
        success: end ? end.success : null,
      };
    });
}

// Un appel appartient à la dernière étape commencée avant son horodatage.
export function buildTree(job, events) {
  const steps = job.steps ?? [];
  const grouped = steps.map(() => []);
  for (const call of buildCalls(events)) {
    const t = Date.parse(call.ts);
    let index = 0;
    steps.forEach((s, i) => {
      if (s.startedAt != null && s.startedAt <= t) index = i;
    });
    grouped[index].push(call);
  }
  return {
    job: {
      id: job.id,
      title: job.title,
      kind: job.kind,
      status: job.status,
      error: job.error ?? null,
      createdAt: job.createdAt ?? null,
      endedAt: job.endedAt ?? null,
      totalMs: job.createdAt != null && job.endedAt != null ? job.endedAt - job.createdAt : null,
    },
    steps: steps.map((s, i) => ({
      label: s.label,
      state: s.state,
      skipped: Boolean(s.skipped),
      startedAt: s.startedAt ?? null,
      endedAt: s.endedAt ?? null,
      durationMs: s.startedAt != null && s.endedAt != null ? s.endedAt - s.startedAt : null,
      calls: grouped[i],
    })),
    notices: events.filter((e) => NOTICE_TYPES.has(e.type)),
  };
}

export function formatDuration(ms) {
  if (ms == null) return '—';
  const total = Math.round(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h} h ${m} min ${s} s`;
  if (m) return `${m} min ${s} s`;
  return `${s} s`;
}

const oneLine = (text) => String(text).replace(/\s+/g, ' ').replace(/`/g, "'");
const outcome = (success) => (success === true ? 'ok' : success === false ? 'échec' : 'en cours');

export function toMarkdown(tree) {
  const { job, steps, notices } = tree;
  const lines = [
    `# Journal du job ${job.id.slice(0, 8)} — ${job.title ?? ''}`,
    '',
    `Statut : ${job.status} · Total : ${formatDuration(job.totalMs)}${job.error ? ` · Erreur : ${oneLine(job.error)}` : ''}`,
    '',
  ];
  for (const step of steps) {
    const time = step.skipped ? 'sautée' : formatDuration(step.durationMs);
    lines.push(`- ${step.label} — ${time}`);
    for (const call of step.calls) {
      lines.push(`  - ${call.name} \`${oneLine(call.detail)}\` — ${formatDuration(call.durationMs)} — ${outcome(call.success)}`);
    }
  }
  if (notices.length) {
    lines.push('', '## Erreurs et questions', '');
    for (const n of notices) {
      lines.push(`- ${n.ts} ${n.type === 'error' ? 'Erreur' : 'Question'} : ${oneLine(n.message ?? n.question ?? '')}`);
    }
  }
  return `${lines.join('\n')}\n`;
}
