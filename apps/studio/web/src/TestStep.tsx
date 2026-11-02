import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Button } from '@sparks/ui/Button';
import { Input } from '@sparks/ui/Input';
import { Textarea } from '@sparks/ui/Textarea';
import type { Draft } from './draft';
import Err from './Err';
import type { Activity } from './sparkyStore';
import { createTour, discardTour, waitForTour } from './tourApi';
import { isHttpUrl } from './tourBridge';
import type { TourAnalysis } from './tourFlow';
import { analyseTour } from './tourPipeline';
import { agentAvailable, AGENT_TERMINAL, cancelAgentRun, continueAgentRun, getAgentRun, openAgentLogin, startAgentRun, type AgentRun } from './testflowAgent';

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  hidden: boolean;
  onBusy: (busy: boolean, activity?: Activity) => void;
  onShots: (items: { file: File; caption: string }[]) => void;
  onAnalysis: (analysis: TourAnalysis | undefined) => void;
};

type TestFile = { name: string; content: string };
type Phase = 'idle' | 'running' | 'analysing';

const POLL_MS = 1500;
const AGENT_HINT = 'Agent TestFlow introuvable : lancez-le sur cette machine (npm start dans apps/studio/agent), puis rechargez cette page.';

// Reste monté (masqué) hors de son étape : un run en cours survit à la navigation, comme la visite guidée.
export default function TestStep({ draft, update, fill, hidden, onBusy, onShots, onAnalysis }: Props) {
  const [files, setFiles] = useState<TestFile[]>([]);
  const [pasteName, setPasteName] = useState('parcours.ts');
  const [paste, setPaste] = useState('');
  const [agent, setAgent] = useState<boolean | null>(null); // null : détection en cours
  const [phase, setPhase] = useState<Phase>('idle');
  const [status, setStatus] = useState('');
  const [run, setRun] = useState<AgentRun>();
  const [error, setError] = useState('');
  const [result, setResult] = useState<TourAnalysis>();
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | undefined>(undefined);
  const runId = useRef<string | undefined>(undefined);
  const busy = phase !== 'idle';
  const busyRef = useRef(false);
  busyRef.current = busy;
  const url = draft.tourUrl;
  const canStart = isHttpUrl(url.trim()) && files.length > 0 && agent !== false && !busy;

  const activity: Activity | undefined = phase === 'running'
    ? run?.status === 'login-required' || run?.status === 'login-open'
      ? { quoi: 'J’attends votre connexion', pourquoi: 'pour reprendre le test là où il s’arrête' }
      : { quoi: 'Je lance vos tests E2E', pourquoi: 'pour enregistrer le parcours de l’application' }
    : phase === 'analysing'
      ? { quoi: 'J’analyse votre parcours', pourquoi: 'pour préparer le contexte de la vidéo' }
      : undefined;

  useEffect(() => {
    onBusy(busy, activity);
  }, [busy, activity?.quoi, activity?.pourquoi, onBusy]);
  useEffect(() => {
    agentAvailable().then(setAgent);
  }, []);
  useEffect(
    () => () => {
      abort.current?.abort();
      if (runId.current) void cancelAgentRun(runId.current);
    },
    [],
  );

  async function addFiles(list: FileList) {
    const picked = Array.from(list);
    const tests = picked.filter((f) => f.name.toLowerCase().endsWith('.ts'));
    const loaded = await Promise.all(tests.map(async (f) => ({ name: f.name, content: await f.text() })));
    setFiles((prev) => [...prev, ...loaded]);
    setError(loaded.length < picked.length ? 'Seuls les fichiers .ts sont acceptés.' : '');
  }

  function addPaste() {
    const content = paste.trim();
    if (!content) return;
    setFiles((prev) => [...prev, { name: pasteName.trim() || 'parcours.ts', content }]);
    setPaste('');
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    if (!busy && e.dataTransfer.files.length) void addFiles(e.dataTransfer.files);
  }

  async function start() {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setError('');
    setResult(undefined);
    setRun(undefined);
    if (draft.tourId) void discardTour(draft.tourId);
    update({ tourDone: false, tourReviewed: false, tourId: '' });
    onAnalysis(undefined);
    setPhase('running');
    setStatus('Sparky est en train d’analyser…');
    try {
      if (!(await agentAvailable())) throw new Error(AGENT_HINT);
      const made = await createTour(url.trim());
      if (ctl.signal.aborted) {
        void discardTour(made.id);
        return;
      }
      update({ tourId: made.id, tourTarget: made.target });
      runId.current = await startAgentRun({ tests: files, baseUrl: url.trim(), tourId: made.id, token: made.token });
      let current: AgentRun;
      for (;;) {
        current = await getAgentRun(runId.current);
        ctl.signal.throwIfAborted();
        setRun(current);
        if (AGENT_TERMINAL.includes(current.status)) break;
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        ctl.signal.throwIfAborted();
      }
      runId.current = undefined;
      if (current.status !== 'done') throw new Error(current.message);
      setPhase('analysing');
      const view = await waitForTour(made.id, ctl.signal);
      ctl.signal.throwIfAborted();
      const analysis = await analyseTour({ id: made.id, target: made.target, view, signal: ctl.signal, update, fill, onShots, onStatus: setStatus });
      setResult(analysis);
      onAnalysis(analysis);
    } catch (err) {
      if (ctl.signal.aborted) return;
      setError((err as Error).message);
    } finally {
      if (!ctl.signal.aborted) {
        setPhase('idle');
        setStatus('');
      }
    }
  }

  async function login(action: 'open' | 'continue') {
    if (!runId.current) return;
    try {
      setRun(await (action === 'open' ? openAgentLogin : continueAgentRun)(runId.current));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function abandon() {
    abort.current?.abort();
    if (runId.current) void cancelAgentRun(runId.current);
    runId.current = undefined;
    if (draft.tourId) void discardTour(draft.tourId);
    update({ tourId: '', tourDone: false, tourReviewed: false });
    onAnalysis(undefined);
    setPhase('idle');
    setStatus('');
    setRun(undefined);
    setResult(undefined);
  }

  return (
    <section className="panel" hidden={hidden}>
      <h2>Tests E2E</h2>
      <p className="hint" role="status">
        {agent === null ? 'Recherche de l’agent TestFlow…' : agent ? 'Agent TestFlow détecté.' : AGENT_HINT}
      </p>
      <p className="hint">
        Les tests s’exécutent sur votre machine (Playwright). Le parcours (pages, clics, captures, sans valeurs saisies) est envoyé à Studio puis aux modèles GitHub Copilot pour préparer la vidéo.
      </p>
      <label>
        Adresse de base du test (utilisée si le fichier .ts n’en définit pas)
        <Input
          type="text"
          inputMode="url"
          data-sparky="tourUrl"
          value={url}
          disabled={busy}
          onChange={(e) => update({ tourUrl: e.target.value })}
          placeholder="https://app.exemple.com"
        />
      </label>
      <div
        className="drop"
        data-dragging={dragging}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <b>Glissez vos fichiers .ts ici</b>
        <span>Ou collez le contenu d’un fichier ci-dessous.</span>
        <Button type="button" appearance="ghost" disabled={busy} onClick={() => picker.current?.click()}>Choisir des fichiers</Button>
        <input ref={picker} type="file" accept=".ts" multiple hidden onChange={(e) => e.currentTarget.files && void addFiles(e.currentTarget.files)} />
      </div>
      <label>
        Nom du fichier collé
        <Input type="text" value={pasteName} disabled={busy} onChange={(e) => setPasteName(e.target.value)} />
      </label>
      <label>
        Contenu du fichier .ts
        <Textarea rows={6} value={paste} disabled={busy} onChange={(e) => setPaste(e.target.value)} />
      </label>
      <Button type="button" appearance="ghost" disabled={busy || !paste.trim()} onClick={addPaste}>Ajouter ce fichier</Button>
      {files.length > 0 && (
        <ul>
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              {f.name}{' '}
              <Button type="button" appearance="ghost" disabled={busy} onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}>Retirer</Button>
            </li>
          ))}
        </ul>
      )}
      {busy ? (
        <Button type="button" appearance="ghost" onClick={abandon}>Abandonner le test</Button>
      ) : (
        <Button type="button" appearance="ghost" data-sparky="testStart" disabled={!canStart} onClick={start}>
          {draft.tourDone ? 'Relancer les tests' : 'Lancer les tests'}
        </Button>
      )}
      {busy && <p className="hint" role="status">{status}</p>}
      {busy && run?.message && <p className="hint">{run.message}</p>}
      {busy && run?.status === 'login-required' && (
        <Button type="button" appearance="ghost" onClick={() => login('open')}>Ouvrir la page de connexion</Button>
      )}
      {busy && run?.status === 'login-open' && (
        <Button type="button" onClick={() => login('continue')}>Continuer après connexion</Button>
      )}
      {error && <Err text={error} />}
      {!busy && draft.tourDone && (
        <p className="hint" role="status">
          {result
            ? `Parcours analysé (${draft.tourStepCount} étapes). Relisez-le aux étapes suivantes.`
            : `Parcours enregistré (${draft.tourStepCount} étapes), sans analyse IA. Complétez les champs aux étapes suivantes.`}
        </p>
      )}
    </section>
  );
}
