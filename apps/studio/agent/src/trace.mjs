import { strFromU8, unzipSync } from 'fflate';

// Lit un trace.zip Playwright : actions du contexte, étapes (test.step), instantanés (URL après action) et captures d'écran.
export function readTrace(zipBytes) {
  const entries = unzipSync(zipBytes);
  const actions = [];
  const steps = [];
  const frames = [];
  const ends = new Map();
  const urlsAfter = new Map();

  for (const [name, bytes] of Object.entries(entries)) {
    if (!name.endsWith('.trace')) continue;
    for (const line of strFromU8(bytes).split('\n')) {
      if (!line.trim()) continue;
      let e;
      try {
        e = JSON.parse(line);
      } catch {
        continue;
      }
      if (e.type === 'before' && e.method === 'test.step') {
        steps.push({ title: e.title ?? '', startTime: e.startTime });
      } else if (e.type === 'before' && e.class === 'Frame') {
        actions.push({ callId: e.callId, method: e.method, params: e.params ?? {}, startTime: e.startTime });
      } else if (e.type === 'after') {
        ends.set(e.callId, e.endTime);
      } else if (e.type === 'frame-snapshot' && e.snapshot?.isMainFrame && e.snapshot.phase === 'after') {
        urlsAfter.set(e.snapshot.callId, e.snapshot.frameUrl);
      } else if (e.type === 'screencast-frame' && typeof e.file === 'string') {
        frames.push({ timestamp: e.timestamp, file: e.file });
      }
    }
  }

  for (const a of actions) {
    a.endTime = ends.get(a.callId) ?? a.startTime;
    a.urlAfter = urlsAfter.get(a.callId);
  }
  actions.sort((a, b) => a.startTime - b.startTime);
  steps.sort((a, b) => a.startTime - b.startTime);
  frames.sort((a, b) => a.timestamp - b.timestamp);

  return { actions, steps, frames, read: (file) => entries[file] };
}
