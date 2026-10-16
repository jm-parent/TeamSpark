import { homedir, tmpdir } from 'node:os';
import { dirname, resolve, sep } from 'node:path';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const within = (p, roots) => roots.some((r) => p === r || p.startsWith(r + sep));

// Une commande ne sort jamais du dossier du job : pas de « .. », de chemin absolu, de ~ ni de variable d'environnement.
const SHELL_BAD = /`|\$\(|\b(curl|wget|nc|ssh|scp|powershell|pwsh|eval|env|printenv)\b|\b(bash|sh)\s+-c\b|\/proc\/|\.\.|\s-(exec|execdir|ok|delete)\b|(^|[\s"'=])(\/|~|\\\\)|[A-Za-z]:[\\/]|\$env:|%\w+%/;

// Variables qui changeraient le comportement d'un outil autorisé : jamais assignables.
const ASSIGN_OK = /^(?!NODE_|NPM_|npm_|PATH=|LD_|BASH_|ENV=|IFS=|SHELL=|HOME=|PYTHON)[A-Za-z_]\w*=\S*$/;

export const ALLOWED_HINT =
  'Commandes permises : cd ls cat head tail wc grep find sed -n cp mv mkdir echo test which sleep zip fc-list du ffmpeg ffprobe, hyperframes (binaire direct), node <skills>/…, rm de chemins relatifs, assignations VAR=valeur ; pas de python, npm install, ni réseau hors npx hyperframes, ni sous-shell.';

// Découpe aux séparateurs (&&, ||, ;, |, retour ligne) hors guillemets : grep "a\|b" reste un seul segment.
const splitSegments = (cmd) => {
  const out = [];
  let cur = '';
  let quote = '';
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (quote) {
      cur += c;
      if (c === quote) quote = '';
      else if (c === '\\' && quote === '"') cur += cmd[++i] ?? '';
    } else if (c === '"' || c === "'") (quote = c), (cur += c);
    else if (c === '\\') cur += c + (cmd[++i] ?? '');
    else if (c === ';' || c === '|' || c === '&' || c === '\n') {
      if ((c === '|' || c === '&') && cmd[i + 1] === c) i++;
      else if (c === '&' && cmd[i + 1] !== '&') {
        cur += c; // « & » seul (ex. 2>&1) n'est pas un séparateur
        continue;
      }
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
};

// L'agent de rendu lit le storyboard et écrit la composition dans le dossier du job : on borne lecture, écriture et commandes.
export function createGuard({ jobDir, skillsDir, log = () => {} }) {
  jobDir = resolve(jobDir);
  skillsDir = resolve(skillsDir);
  const readRoots = [jobDir, skillsDir, resolve(tmpdir()), resolve(homedir(), '.hyperframes')];
  const writeRoots = [jobDir, resolve(tmpdir())];
  const shellOk = new RegExp(
    `^(timeout\\s+\\d+\\s+)?(HYPERFRAMES_\\w+=\\S+\\s+)*(cd|ls|cat|mkdir|cp|mv|echo|pwd|head|tail|wc|grep|test|which|find|zip|sleep|sed\\s+-n|fc-list|du|ffmpeg|ffprobe|npx\\s+(--yes\\s+|-y\\s+|--no-install\\s+)?hyperframes|hyperframes|node\\s+["']?${escapeRe(skillsDir)})\\b`,
  );

  const RM_OK = /^rm(\s+(-[rf]+|[\w][\w./-]*))+$/; // chemins relatifs sans « .. »
  const segmentOk = (s) => {
    s = s.trim().replace(/^do\s+/, '');
    return !s || s === 'done' || /^for\s+\w+\s+in\s/.test(s) || ASSIGN_OK.test(s) || shellOk.test(s) || (RM_OK.test(s) && !s.includes('..'));
  };

  const shellAllowed = (cmd) =>
    !SHELL_BAD.test(cmd) &&
    !cmd.replaceAll(jobDir, '').includes(dirname(jobDir)) && // pas d'accès aux dossiers des autres jobs
    splitSegments(cmd).every(segmentOk);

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
      const feedback =
        req.kind === 'shell' ? `Commande non autorisée dans cet environnement automatique. ${ALLOWED_HINT}` : 'Action non autorisée dans cet environnement automatique.';
      return { kind: 'reject', feedback };
    }
    return { kind: 'approve-once' };
  };
  return { guard, shellAllowed };
}
