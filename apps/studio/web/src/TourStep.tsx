import { useEffect, useRef, useState } from 'react';
import { withBase } from './base';
import type { Draft } from './draft';
import Err from './Err';
import { unlock } from './achievementsStore';
import Journal from './Journal';
import type { Activity } from './sparkyStore';
import { analyzeTour, createTour, discardTour, fetchTourMarkdown, fetchTourShot, waitForTour, type TourSession, type TourView } from './tourApi';
import { bridge, detectExtension, isHttpUrl, listen } from './tourBridge';
import { formValues, hostOf, markdownRequest, pickShots, storyboard, type TourAnalysis } from './tourFlow';
import { simulateTour } from './tourSimulator';

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  hidden: boolean;
  onBusy: (busy: boolean, activity?: Activity) => void;
  onShots: (items: { file: File; caption: string }[]) => void;
  onAnalysis: (analysis: TourAnalysis | undefined) => void;
};

type Phase = 'idle' | 'recording' | 'analysing';

// Reste monté (masqué) hors de son étape : une visite ou une analyse en cours survit à la navigation.
export default function TourStep({ draft, update, fill, hidden, onBusy, onShots, onAnalysis }: Props) {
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
  const busyRef = useRef(false);
  busyRef.current = busy;
  const url = draft.tourUrl;
  const canStart = isHttpUrl(url.trim()) && (!!version || import.meta.env.DEV);

  const activity = phase === 'recording'
    ? status.startsWith('Création')
      ? { quoi: 'Je prépare la visite guidée', pourquoi: 'pour ouvrir une session de capture' }
      : { quoi: 'J’enregistre votre visite', pourquoi: 'pour garder les étapes et captures utiles' }
    : phase === 'analysing'
      ? status.startsWith('Chargement des captures')
        ? { quoi: 'Je récupère les captures', pourquoi: 'pour compléter les informations de votre vidéo' }
        : { quoi: 'J’analyse votre visite', pourquoi: 'pour préparer le parcours de la vidéo' }
      : undefined;

  useEffect(() => {
    onBusy(busy, activity);
  }, [busy, activity?.quoi, activity?.pourquoi, onBusy]);
  useEffect(() => {
    detectExtension().then(setVersion);
  }, []);
  useEffect(() => listen((m) => { if (m.type === 'pong') setVersion(m.version || 'inconnue'); }), []);
  useEffect(
    () =>
      listen((m) => {
        if (!busy) return;
        if (m.type === 'state') setProgress(`${m.events} actions et ${m.shots} captures enregistrées`);
        else if (m.type === 'started' || m.type === 'uploaded') setError('');
        else if (m.type === 'error') setError(m.message);
      }),
    [busy],
  );
  useEffect(
    () => () => {
      if (busyRef.current) bridge.cancel();
      abort.current?.abort();
    },
    [],
  );

  async function start() {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setError('');
    setErrorLog([]);
    setProgress('');
    setResult(undefined);
    if (draft.tourId) void discardTour(draft.tourId);
    update({ tourDone: false, tourReviewed: false, tourId: '' });
    onAnalysis(undefined);
    setPhase('recording');
    setStatus('Création de la session…');
    let created: TourSession | undefined;
    let view: TourView | undefined;
    try {
      const made = await createTour(url.trim());
      created = made;
      if (ctl.signal.aborted) {
        void discardTour(made.id);
        return;
      }
      setSession(made);
      update({ tourId: made.id, tourTarget: made.target });
      bridge.start({ id: made.id, token: made.token, url: made.target });
      setStatus('Enregistrement en cours : naviguez dans l’onglet ouvert par l’extension, puis arrêtez l’enregistrement depuis l’extension.');
      view = await waitForTour(made.id, ctl.signal);
      ctl.signal.throwIfAborted();
      setPhase('analysing');
      setStatus('Analyse de la visite…');
      const title = hostOf(made.target).slice(0, 80);
      // Le job serveur continue après un abandon : une visite relancée peut recevoir un 429 jusqu'à sa fin.
      const { analysis } = await analyzeTour(made.id, title, (line) => { if (!ctl.signal.aborted) setStatus(line); }, ctl.signal);
      ctl.signal.throwIfAborted();
      setStatus('Chargement des captures…');
      const picked = pickShots(analysis, (view.tour?.shots ?? []).map((s) => s.id));
      const files = await Promise.all(picked.map(async (p) => ({ file: await fetchTourShot(made.id, p.id, ctl.signal), caption: p.caption })));
      ctl.signal.throwIfAborted();
      const markdown = await fetchTourMarkdown(made.id, markdownRequest(analysis, title));
      ctl.signal.throwIfAborted();
      fill(formValues(analysis, title));
      const board = storyboard(analysis.sequences);
      update({ repoContext: markdown, tourDone: true, tourReviewed: false, tourStepCount: view.steps?.length ?? 0, ...(board && { focus: board }) });
      onShots(files);
      setResult(analysis);
      onAnalysis(analysis);
    } catch (err) {
      if (ctl.signal.aborted) return;
      const message = (err as Error).message;
      let text = message;
      // Visite reçue mais analyse en échec : on garde les captures et on laisse le formulaire vide.
      if (created && view?.tour) {
        const id = created.id;
        try {
          const files = await Promise.all(view.tour.shots.slice(0, 8).map(async (s) => ({ file: await fetchTourShot(id, s.id, ctl.signal), caption: '' })));
          if (ctl.signal.aborted) return;
          update({ repoContext: view.markdown ?? '', tourDone: true, tourReviewed: false, tourStepCount: view.steps?.length ?? 0 });
          onShots(files);
          text = `Analyse impossible : ${message}. Le parcours et les captures sont conservés : complétez le formulaire à la main, ou refaites une visite.`;
        } catch {
          if (ctl.signal.aborted) return;
        }
      }
      setError(text);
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
    update({ tourId: '', tourDone: false, tourReviewed: false });
    onAnalysis(undefined);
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
          data-sparky="tourUrl"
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
      <div className="hint">
        <a className="btn ghost with-icon" href={withBase('/api/extension.zip')} download onClick={() => unlock('extension')}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" />
          </svg>
          {version ? 'Retélécharger l’extension' : 'Télécharger l’extension'}
        </a>
        {version === undefined && (
          <ol>
            <li>Dézippez le fichier téléchargé.</li>
            <li>Ouvrez <code>chrome://extensions</code> (ou <code>edge://extensions</code>) et activez le mode développeur.</li>
            <li>Cliquez sur « Charger l’extension non empaquetée » et choisissez le dossier <code>teamspark-extension</code>.</li>
            <li>Rechargez cette page.</li>
          </ol>
        )}
      </div>
      <p className="hint">
        Vous vous connectez et naviguez vous-même. Le parcours (pages, clics, saisies hors champs sensibles) et des captures d’écran sont envoyés à Studio puis aux modèles GitHub Copilot pour l’analyse : utilisez des données de démonstration.
      </p>
      {busy ? (
        <button type="button" className="btn ghost" onClick={abandon}>Abandonner la visite</button>
      ) : (
        <button type="button" className="btn ghost" data-sparky="tourStart" disabled={!canStart} onClick={start}>
          {draft.tourDone ? 'Refaire une visite' : 'Démarrer la visite'}
        </button>
      )}
      {import.meta.env.DEV && phase === 'recording' && session && (
        <button type="button" className="btn ghost" onClick={simulate}>Simuler une visite (développement)</button>
      )}
      {busy && <p className="hint" role="status">{status}{progress && ` · ${progress}`}</p>}
      {!busy && draft.tourDone && (
        <>
          <p className="hint" role="status">
            {result
              ? `Visite analysée (${draft.tourStepCount} étapes). Relisez et complétez les champs aux étapes suivantes.`
              : `Visite enregistrée (${draft.tourStepCount} étapes), sans analyse IA. Complétez les champs aux étapes suivantes.`}
          </p>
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
      {error && <Err text={error} />}
      {error && errorLog.length > 0 && <Journal log={errorLog} open />}
    </section>
  );
}
