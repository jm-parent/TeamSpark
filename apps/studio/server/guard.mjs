import { homedir, tmpdir } from 'node:os';
import { dirname, resolve, sep } from 'node:path';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const within = (p, roots) => roots.some((r) => p === r || p.startsWith(r + sep));

const SHELL_BAD = /`|\$\(|\b(curl|wget|nc|ssh|scp|powershell|pwsh|eval|env|printenv)\b|\b(bash|sh)\s+-c\b|\/proc\/|(\.\.\/){3}|\s-(exec|execdir|ok|delete)\b/;

// L'agent lit un README rédigé par l'utilisateur : on borne ce qu'il peut lire, écrire et exécuter.
export function createGuard({ jobDir, skillsDir, onShell = () => {}, log = () => {} }) {
  jobDir = resolve(jobDir);
  skillsDir = resolve(skillsDir);
  const readRoots = [jobDir, skillsDir, resolve(tmpdir()), resolve(homedir(), '.hyperframes')];
  const writeRoots = [jobDir, resolve(tmpdir())];
  const shellOk = new RegExp(
    `^(timeout\\s+\\d+\\s+)?(HYPERFRAMES_\\w+=\\S+\\s+)*(cd|ls|cat|mkdir|cp|mv|echo|pwd|head|tail|wc|grep|test|which|find|zip|sleep|sed\\s+-n|ffmpeg|ffprobe|npx\\s+(--yes\\s+|-y\\s+|--no-install\\s+)?hyperframes|hyperframes|node\\s+["']?${escapeRe(skillsDir)})\\b`,
  );

  const RM_OK = /^rm(\s+(-[rf]+|[\w][\w./-]*))+$/; // chemins relatifs sans « .. »
  const segmentOk = (s) => {
    s = s.trim().replace(/^do\s+/, '');
    return !s || s === 'done' || /^for\s+\w+\s+in\s/.test(s) || shellOk.test(s) || (RM_OK.test(s) && !s.includes('..'));
  };

  const shellAllowed = (cmd) =>
    !SHELL_BAD.test(cmd) &&
    !cmd.replaceAll(jobDir, '').includes(dirname(jobDir)) && // pas d'accès aux dossiers des autres jobs
    cmd.split(/&&|\|\||;|\||\n/).every(segmentOk);

  const guard = (req) => {
    const target = req.path ?? req.fileName ?? req.filePath;
    const abs = target ? resolve(jobDir, String(target)) : undefined;
    const cmd = String(req.fullCommandText ?? '');
    let ok = true;
    if (req.kind === 'read') ok = !abs || within(abs, readRoots);
    else if (req.kind === 'write') ok = !abs || within(abs, writeRoots);
    else if (req.kind === 'shell') ok = shellAllowed(cmd);
    else if (req.kind === 'url' || req.kind === 'mcp') ok = false;

    if (!ok) {
      log(`refusé : ${req.kind} ${(cmd || target || '').slice(0, 120)}`);
      return { kind: 'reject', feedback: 'Action non autorisée dans cet environnement automatique.' };
    }
    if (req.kind === 'shell') onShell(cmd);
    return { kind: 'approve-once' };
  };
  return { guard, shellAllowed };
}
