import { useEffect, useRef, useState } from 'react';
import type { Draft } from './draft';
import Journal from './Journal';
import { analyzeTour, createTour, discardTour, fetchTourMarkdown, fetchTourShot, waitForTour, type TourSession } from './tourApi';
import { bridge, detectExtension, isHttpUrl, listen } from './tourBridge';
import { formValues, hostOf, markdownRequest, pickShots, storyboard, type TourAnalysis } from './tourFlow';
import { simulateTour } from './tourSimulator';

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  hidden: boolean;
  onBusy: (busy: boolean) => void;
  onShots: (items: { file: File; caption: string }[]) => void;
};

type Phase = 'idle' | 'recording' | 'analysing';

// Reste monté (masqué) hors de son étape : une visite ou une analyse en cours survit à la navigation.
export default function TourStep({ draft, update, fill, hidden, onBusy, onShots }: Props) {
  const [version, setVersion] = useState<string | undefined | null>(null); // null : détection en cours
  const [phase, setPhase] = useState<Phase>('idle');
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [errorLog, setErrorLog] = useState<string[]>([]);
  const [session, setSession] = useState<TourSession>();
  const [result, setResult] = useState<TourAnalysis>();
  const abort = useRef<AbortController | undefined>(undefined);
  const busy = phase !== 'idle';
  const url = draft.tourUrl;
  const canStart = isHttpUrl(url.trim()) && (!!version || import.meta.env.DEV);

  useEffect(() => {
    onBusy(busy);
  }, [busy, onBusy]);
  useEffect(() => {
    detectExtension().then(setVersion);
  }, []);
  useEffect(
    () =>
      listen((m) => {
        if (!busy) return;
        if (m.type === 'state') setProgress(`${m.events} actions et ${m.shots} captures enregistrées`);
        else if (m.type === 'error') setError(m.message);
      }),
    [busy],
  );
  useEffect(() => () => abort.current?.abort(), []);

  async function start() {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setError('');
    setErrorLog([]);
    setProgress('');
    setResult(undefined);
    if (draft.tourId) void discardTour(draft.tourId);
    update({ tourDone: false, tourId: '' });
    setPhase('recording');
    setStatus('Création de la session…');
    try {
      const created = await createTour(url.trim());
      if (ctl.signal.aborted) {
        void discardTour(created.id);
        return;
      }
      setSession(created);
      update({ tourId: created.id, tourTarget: created.target });
      bridge.start({ id: created.id, token: created.token, url: created.target });
      setStatus('Enregistrement en cours : naviguez dans l’onglet ouvert par l’extension, puis arrêtez l’enregistrement depuis l’extension.');
      const view = await waitForTour(created.id, ctl.signal);
      ctl.signal.throwIfAborted();
      setPhase('analysing');
      setStatus('Analyse de la visite…');
      const title = hostOf(created.target);
      // Le job serveur continue après un abandon : une visite relancée peut recevoir un 429 jusqu'à sa fin.
      const { analysis } = await analyzeTour(created.id, title, (line) => { if (!ctl.signal.aborted) setStatus(line); }, ctl.signal);
      ctl.signal.throwIfAborted();
      setStatus('Chargement des captures…');
      const picked = pickShots(analysis, (view.tour?.shots ?? []).map((s) => s.id));
      const files = await Promise.all(picked.map(async (p) => ({ file: await fetchTourShot(created.id, p.id, ctl.signal), caption: p.caption })));
      ctl.signal.throwIfAborted();
      const markdown = await fetchTourMarkdown(created.id, markdownRequest(analysis, title));
      ctl.signal.throwIfAborted();
      fill(formValues(analysis, title));
      const board = storyboard(analysis.sequences);
      update({ repoContext: markdown, tourDone: true, tourStepCount: view.steps?.length ?? 0, ...(board && { focus: board }) });
      onShots(files);
      setResult(analysis);
    } catch (err) {
      if (ctl.signal.aborted) return;
      setError((err as Error).message);
      setErrorLog((err as { log?: string[] }).log ?? []);
    } finally {
      if (!ctl.signal.aborted) {
        setPhase('idle');
        setStatus('');
      }
    }
  }

  function abandon() {
    abort.current?.abort();
    bridge.cancel();
    if (session) void discardTour(session.id);
    setSession(undefined);
    update({ tourId: '', tourDone: false });
    setPhase('idle');
    setStatus('');
    setProgress('');
  }

  async function simulate() {
    if (!session) return;
    try {
      await simulateTour(session);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="panel" hidden={hidden}>
      <h2>Visite guidée</h2>
      <label>
        Adresse du site ou de l’application à présenter
        <input
          type="text"
          inputMode="url"
          value={url}
          disabled={busy}
          onChange={(e) => update({ tourUrl: e.target.value })}
          placeholder="https://app.exemple.com"
        />
      </label>
      <p className="hint" role="status">
        {version === null
          ? 'Recherche de l’extension TeamSpark…'
          : version
            ? `Extension TeamSpark détectée (version ${version}).`
            : 'Extension TeamSpark introuvable : installez-la, puis rechargez cette page.'}
      </p>
      <p className="hint">
        Vous vous connectez et naviguez vous-même. Le parcours (pages, clics, saisies hors champs sensibles) et des captures d’écran sont envoyés à Studio puis aux modèles GitHub Copilot pour l’analyse : utilisez des données de démonstration.
      </p>
      {busy ? (
        <button type="button" className="btn ghost" onClick={abandon}>Abandonner la visite</button>
      ) : (
        <button type="button" className="btn ghost" disabled={!canStart} onClick={start}>
          {draft.tourDone ? 'Refaire une visite' : 'Démarrer la visite'}
        </button>
      )}
      {import.meta.env.DEV && phase === 'recording' && session && (
        <button type="button" className="btn ghost" onClick={simulate}>Simuler une visite (développement)</button>
      )}
      {busy && <p className="hint" role="status">{status}{progress && ` · ${progress}`}</p>}
      {!busy && draft.tourDone && (
        <>
          <p className="hint" role="status">Visite analysée ({draft.tourStepCount} étapes). Relisez et complétez les champs aux étapes suivantes.</p>
          {result && (
            <div className="deck-recap">
              {result.description && <p><b>Ce que l’IA a compris :</b> {result.description}</p>}
              {result.interpretation && <p><b>Interprétation :</b> {result.interpretation}</p>}
              {result.sequences.length > 0 && (
                <>
                  <p><b>Proposition de vidéo</b> (modifiable à l’étape « Style &amp; durée ») :</p>
                  <ol>
                    {result.sequences.map((s, i) => (
                      <li key={i}><b>{s.title}</b>{s.description && ` — ${s.description}`}</li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {error && errorLog.length > 0 && <Journal log={errorLog} open />}
    </section>
  );
}
