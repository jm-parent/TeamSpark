// Porte de permissions du worker : n'autorise que les commandes et chemins nécessaires à lemo-wake.
import { basename, join, resolve, sep } from 'node:path';

// Filtre par nom d'exécutable : ce n'est PAS une frontière de sécurité. Les arguments ne sont pas contrôlés
// (cat, cp, mv acceptent n'importe quel chemin ; python3 et uv run python -c exécutent du code arbitraire).
// L'isolation réelle des jobs doit venir du conteneur ou du système, pas de cette liste.
export const SHELL_COMMANDS = new Set([
  'node', 'npm', 'npx', 'uv', 'python', 'python3', 'py', 'ffmpeg', 'ffprobe', 'mkdir', 'ls', 'cat', 'cp', 'mv',
  'Set-Location', 'Test-Path', 'Get-Content', 'Get-ChildItem', 'Get-Item', 'Select-Object', 'Where-Object', 'Measure-Object', 'Out-String',
]);

// Nom que le SDK donne à un appel dont l'exécutable est une expression (ex. & '<chemin>' ...).
const EXPRESSION_CALL = '<command with expression as name>';

export function within(root, target) {
  if (!target) return false;
  const base = resolve(root);
  const path = resolve(target);
  return path === base || path.startsWith(base + sep);
}

const executableName = (id) => basename(String(id ?? '')).replace(/\.exe$/i, '');

function segmentAllowed(segment, scriptsDir) {
  const id = String(segment?.identifier ?? '');
  if (id === EXPRESSION_CALL) return String(segment.fullCommandText ?? '').startsWith(`& '${scriptsDir}`);
  if (within(scriptsDir, id)) return true;
  return SHELL_COMMANDS.has(executableName(id));
}

export function decideRequest(request, { jobDir, skillDir }) {
  switch (request?.kind) {
    case 'shell': {
      // PowerShell fournit commandSegments ; bash fournit commands.
      const segments = (request.commandSegments ?? request.commands ?? []).map((s) => (typeof s === 'string' ? { identifier: s } : s));
      const scriptsDir = join(skillDir, 'scripts');
      if (segments.length === 0 || !segments.every((s) => segmentAllowed(s, scriptsDir))) {
        return { kind: 'reject', feedback: 'Commande non autorisée.' };
      }
      if (request.hasWriteFileRedirection) return { kind: 'reject', feedback: 'Utilise l’outil d’écriture.' };
      return { kind: 'approve-once' };
    }
    case 'write':
      return within(jobDir, request.fileName) ? { kind: 'approve-once' } : { kind: 'reject', feedback: 'Écriture hors du job refusée.' };
    case 'read':
      return [jobDir, skillDir].some((root) => within(root, request.path))
        ? { kind: 'approve-once' }
        : { kind: 'reject', feedback: 'Lecture hors du job refusée.' };
    default:
      return { kind: 'reject', feedback: 'Outil non autorisé.' };
  }
}

export function createPermissionGate({ jobDir, skillDir }) {
  return (request) => decideRequest(request, { jobDir, skillDir });
}

// Réponse aux questions de l'agent quand personne ne peut répondre : l'agent doit trancher seul.
export function unattendedInput() {
  return {
    answer: 'Aucun utilisateur ne peut répondre pendant cette génération : fais le choix le plus sobre et continue.',
    wasFreeform: true,
  };
}
