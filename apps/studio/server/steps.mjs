// Déduit l'étape de génération d'un appel d'outil de l'agent. Le runner ne recule jamais : renvoyer une étape déjà passée est sans effet.
const FILE_TOOLS = /^(create|edit|write|str_replace\w*|apply_patch)$/;

export function stepFromTool(name, args) {
  const a = args && typeof args === 'object' ? args : {};
  if (name === 'skill') return /^brag(-slim)?$/.test(String(a.skill)) ? 'plan' : undefined;
  if (name === 'bash') {
    const cmd = String(a.command ?? '');
    if (/hyperframes(@\S+)?\s+render/.test(cmd)) return 'video-render';
    if (/hyperframes(@\S+)?\s+(init|add|catalog|check|lint|snapshot)/.test(cmd)) return 'video-compose';
    return undefined;
  }
  if (FILE_TOOLS.test(name)) {
    const path = String(a.path ?? a.fileName ?? a.filePath ?? '').replaceAll('\\', '/');
    if (/\/composition\//.test(path)) return 'video-compose';
    if (/brag-plan\.md$|composition-brief\.md$/.test(path)) return 'plan';
  }
  return undefined;
}
