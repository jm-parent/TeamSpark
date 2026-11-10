import { useEffect, useState } from 'react';
import { RecapTree } from '../components/RecapTree.tsx';
import { RecapPaths } from '../components/RecapPaths.tsx';
import { VideoEnginePicker, type GenChoice, type GenEngine } from '../components/VideoEnginePicker.tsx';
import { Button } from '@sparks/ui/Button';
import {
  bragFileUrl,
  errorMessage,
  getBrag,
  getHyperframes,
  getInteractive,
  getJob,
  getRaea,
  getSequenceEstimate,
  getVideo,
  hyperframesFileUrl,
  interactiveFileUrl,
  raeaFileUrl,
  startBrag,
  startHyperframes,
  startInteractive,
  startRaea,
  videoFileUrl,
  type BragStatus,
  type HyperframesEvent,
  type HyperframesState,
  type HyperframesStatus,
  type InteractiveState,
  type Job,
  type RaeaStatus,
  type VideoStatus,
  type VideoUsage,
} from '../api.ts';
import { creepPercent } from '../progressEstimate.ts';
import { useNotify } from '../notify.tsx';

const POLL_MS = 1500;
// Au-delà de ce nombre de caractères, la description de scène est repliée dans le récapitulatif.
const DESCRIPTION_PREVIEW = 160;

const aiu = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const count = (n: number) => Math.round(n).toLocaleString('fr-FR');
const seconds = (s: number) => `${s} s`;

// Étapes des moteurs agents (HyperFrames, Brag, Raea), dans l'ordre (libellés côté serveur : hyperframes.mjs, HF_PHASE_LABELS).
const HF_PHASES = ['Composition', 'Vérification', 'Rendu'];

const ENGINE_LABEL: Record<GenEngine, string> = { hyperframes: 'HyperFrames', brag: 'Brag', raea: 'Raea' };
const AGENT_ENGINES: GenEngine[] = ['hyperframes', 'brag', 'raea'];
const AGENT_FILE_URL: Record<GenEngine, (jobId: string) => string> = { hyperframes: hyperframesFileUrl, brag: bragFileUrl, raea: raeaFileUrl };

// Storyboard interactif : un état par moteur (chacun a son ZIP et son processus côté serveur).
type InteractiveEntry = { interactive: InteractiveState | null; segments: number | null; usage: VideoUsage };
type InteractiveByEngine = Record<GenEngine, InteractiveEntry>;
const loadInteractive = (jobId: string): Promise<InteractiveByEngine> =>
  Promise.all(AGENT_ENGINES.map((e) => getInteractive(jobId, e))).then((entries) =>
    Object.fromEntries(AGENT_ENGINES.map((e, i) => [e, entries[i]])) as InteractiveByEngine,
  );

// Progression et journal du moteur agent, repliés comme dans Studio. Ouvert seulement en cas d'erreur.
function AgentDetails({ hyperframes, events, label: engineLabel }: { hyperframes: HyperframesState | null; events: HyperframesEvent[]; label?: string }) {
  const phase = events.reduce((n, e) => (e.type === 'phase' ? Math.max(n, e.id) : n), 0);
  const lines = events.flatMap((e) => (e.type === 'phase' ? [] : [e.type === 'error' ? `Erreur : ${e.message ?? ''}` : (e.text ?? '')]));
  const label =
    hyperframes?.status === 'error'
      ? 'Erreur'
      : hyperframes?.status === 'done'
        ? 'Terminé'
        : phase > 0
          ? `Étape ${phase}/${HF_PHASES.length} : ${HF_PHASES[phase - 1]}`
          : 'Démarrage…';
  return (
    <details className="hf-details" open={hyperframes?.status === 'error'}>
      <summary>
        <span>Détails de la génération{engineLabel ? ` ${engineLabel}` : ''}</span> <span className="muted small">{label}</span>
      </summary>
      <ol className="hf-steps">
        {HF_PHASES.map((name, i) => {
          const id = i + 1;
          const state = hyperframes?.status === 'done' || id < phase ? 'done' : id === phase ? 'current' : 'todo';
          return (
            <li key={name} className={state}>
              {state === 'done' ? '✓ ' : ''}
              {name}
            </li>
          );
        })}
      </ol>
      <pre className="hf-log" aria-label="Journal de HyperFrames">
        {lines.length > 0 ? lines.join('\n') : 'Aucune ligne pour l’instant.'}
      </pre>
    </details>
  );
}

function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m} min ${s} s` : `${s} s`;
}

type GenerationStep = { label: string; state: 'done' | 'current' | 'todo' };
type GenerationView = {
  startedAt?: string;
  headline: string;
  live: string;
  percent: number;
  steps?: GenerationStep[];
  // Avancement estimé entre deux étapes réelles, à partir de la durée moyenne d’une séquence.
  creep?: { from: number; to: number; since: string; averageMs: number };
};

// Avancement commun aux trois rendus. Seul le texte role="status" est annoncé, et il ne change qu'à chaque étape.
function GenerationProgress({ startedAt, headline, live, percent, steps, creep }: GenerationView) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const started = startedAt ? Date.parse(startedAt) : NaN;
  const exact = creep ? creepPercent(creep.from, creep.to, now - Date.parse(creep.since), creep.averageMs) : percent;
  const shown = Math.floor(exact);
  return (
    <div className="recap-progress gen-progress">
      <div className="meter-head">
        <div>
          <b>{headline}</b>
          {!Number.isNaN(started) && <small>Temps écoulé : {formatDuration(Math.max(0, now - started))}</small>}
        </div>
        <strong>{shown} %</strong>
      </div>
      <div className="meter" role="progressbar" aria-label="Avancement de la génération" aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown} aria-valuetext={headline}>
        <i style={{ width: `${exact}%` }} />
      </div>
      {steps && (
        <ol className="gen-steps">
          {steps.map((step) => (
            <li key={step.label} className={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
              {step.label}
              {step.state === 'done' && <span className="sr-only"> (terminé)</span>}
            </li>
          ))}
        </ol>
      )}
      <p className="muted small" role="status">
        {live}
      </p>
      <p className="muted small">Vous pouvez quitter cet écran : la génération continue.</p>
    </div>
  );
}

// Récapitulatif, rendu puis résultat : la phase vient de l'état serveur, relu pendant le rendu.
export function VideoScreen({ jobId, onBack }: { jobId: string; onBack: () => void }) {
  const [job, setJob] = useState<Job | null>(null);
  const [status, setStatus] = useState<VideoStatus | null>(null);
  const [hfStatus, setHfStatus] = useState<HyperframesStatus | null>(null);
  const [bragStatus, setBragStatus] = useState<BragStatus | null>(null);
  const [raeaStatus, setRaeaStatus] = useState<RaeaStatus | null>(null);
  const [engine, setEngine] = useState<GenChoice>('hyperframes');
  const [interactiveStatus, setInteractiveStatus] = useState<InteractiveByEngine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recapView, setRecapView] = useState<'arbre' | 'liste' | 'chemins'>('arbre');
  const [launching, setLaunching] = useState(false);
  const [showRecap, setShowRecap] = useState(false);
  const [averageSequenceMs, setAverageSequenceMs] = useState<number | null>(null);
  const notify = useNotify();
  const hasInteractive = job?.storyboard?.scenes.some((s) => s.type === 'interactive') ?? false;

  useEffect(() => {
    getJob(jobId).then(setJob).catch((e) => setError(errorMessage(e)));
    getVideo(jobId).then(setStatus).catch((e) => setError(errorMessage(e)));
    getHyperframes(jobId).then(setHfStatus).catch((e) => setError(errorMessage(e)));
    getBrag(jobId).then(setBragStatus).catch((e) => setError(errorMessage(e)));
    getRaea(jobId).then(setRaeaStatus).catch((e) => setError(errorMessage(e)));
    loadInteractive(jobId).then(setInteractiveStatus).catch((e) => setError(errorMessage(e)));
    // Facultatif : sans estimation, la barre reste aux étapes réelles.
    getSequenceEstimate().then((estimate) => setAverageSequenceMs(estimate.ms)).catch(() => {});
  }, [jobId]);

  const rendering = status?.video?.status === 'rendering';
  const hfRendering = hfStatus?.hyperframes?.status === 'rendering';
  const bragRendering = bragStatus?.brag?.status === 'rendering';
  const raeaRendering = raeaStatus?.raea?.status === 'rendering';
  const interactiveRendering = AGENT_ENGINES.some((e) => interactiveStatus?.[e].interactive?.status === 'rendering');
  useEffect(() => {
    if (!rendering && !hfRendering && !bragRendering && !raeaRendering && !interactiveRendering) return;
    const id = setInterval(() => {
      Promise.all([getVideo(jobId), getHyperframes(jobId), getBrag(jobId), getRaea(jobId), loadInteractive(jobId)])
        .then(([video, hyperframes, brag, raea, interactive]) => {
          setStatus(video);
          setHfStatus(hyperframes);
          setBragStatus(brag);
          setRaeaStatus(raea);
          setInteractiveStatus(interactive);
          setError(null);
        })
        .catch((e) => setError(errorMessage(e)));
    }, POLL_MS);
    return () => clearInterval(id);
  }, [jobId, rendering, hfRendering, bragRendering, raeaRendering, interactiveRendering]);

  // Lance un moteur agent. Chaque moteur a son propre processus côté serveur : « Les 3 » en lance trois.
  const launchAgent = async (agent: GenEngine) => {
    const startedAt = new Date().toISOString();
    if (agent === 'brag') {
      const result = await startBrag(jobId);
      setBragStatus((current) => current && ({ ...current, brag: { status: result.status, startedAt } }));
    } else if (agent === 'raea') {
      const result = await startRaea(jobId);
      setRaeaStatus((current) => current && ({ ...current, raea: { status: result.status, startedAt } }));
    } else {
      const result = await startHyperframes(jobId);
      setHfStatus((current) => current && ({ ...current, hyperframes: { status: result.status, startedAt } }));
    }
  };

  // Storyboard interactif : un processus par moteur choisi, chacun produit son ZIP.
  const launchInteractive = async (e: GenEngine) => {
    const result = await startInteractive(jobId, e);
    const startedAt = new Date().toISOString();
    setInteractiveStatus((current) =>
      current && ({ ...current, [e]: { ...current[e], interactive: { status: result.status, startedAt, segments: result.segments }, segments: result.segments } }),
    );
  };

  const launch = async () => {
    setLaunching(true);
    try {
      const picked: GenEngine[] = engine === 'all' ? AGENT_ENGINES : [engine];
      const results = await Promise.allSettled(picked.map(hasInteractive ? launchInteractive : launchAgent));
      const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failed) throw failed.reason;
      setError(null);
    } catch (e) {
      notify('error', errorMessage(e));
    } finally {
      setLaunching(false);
    }
  };

  if (!job?.storyboard || !status || !hfStatus || !bragStatus || !raeaStatus || !interactiveStatus) {
    return (
      <section className="panel">
        {error ? <p className="alert" role="alert">{error}</p> : <p>Chargement…</p>}
        <Button appearance="secondary" onClick={onBack}>
          Retour au storyboard
        </Button>
      </section>
    );
  }

  const { storyboard } = job;
  const totalSeconds = storyboard.scenes.reduce((n, s) => n + s.duree, 0);
  const sceneSummary = `${storyboard.scenes.length} scène${storyboard.scenes.length > 1 ? 's' : ''} · ${seconds(totalSeconds)}${hasInteractive ? ' cumulées' : ''}`;
  const video = status.video;
  const hf = hfStatus.hyperframes;
  const brag = bragStatus.brag;
  const raea = raeaStatus.raea;
  const interactiveOf = (e: GenEngine) => interactiveStatus[e].interactive;
  const interactiveSelected: GenEngine[] = engine === 'all' ? AGENT_ENGINES : [engine];
  const interactiveDoneEngines = AGENT_ENGINES.filter((e) => interactiveOf(e)?.status === 'done');
  const interactiveBusyEngines = AGENT_ENGINES.filter((e) => interactiveOf(e)?.status === 'rendering');
  const interactiveFailed = interactiveSelected.filter((e) => interactiveOf(e)?.status === 'error');
  // Avancement d’un storyboard interactif : une séquence après l’autre, comme les étapes des moteurs agents.
  const interactiveView = (e: GenEngine): GenerationView => {
    const state = interactiveOf(e);
    const total = interactiveStatus[e].segments ?? state?.segments ?? 0;
    const done = state?.segment ?? 0;
    const assembling = total > 0 && done >= total;
    return {
      startedAt: state?.startedAt,
      headline: assembling
        ? 'Assemblage du lecteur et du ZIP'
        : state?.label
          ? `Séquence ${done + 1} / ${total} : ${state.label}`
          : done > 0
            ? `Séquence ${done} / ${total} terminée`
            : 'Démarrage…',
      live: assembling
        ? 'Génération en cours : assemblage du lecteur et du ZIP.'
        : `Génération en cours : ${done} / ${total} séquences terminées.`,
      percent: total ? Math.round((done / total) * 100) : 0,
      creep:
        total > 0 && !assembling && state?.segmentStartedAt && averageSequenceMs
          ? { from: (done / total) * 100, to: ((done + 1) / total) * 100, since: state.segmentStartedAt, averageMs: averageSequenceMs }
          : undefined,
      steps: [
        { label: 'Rendu des séquences', state: assembling ? 'done' : 'current' },
        { label: 'Assemblage du lecteur et du ZIP', state: assembling ? 'current' : 'todo' },
      ],
    };
  };
  const interactiveProgress: GenerationView | null =
    interactiveBusyEngines.length === 0
      ? null
      : interactiveSelected.length > 1
        ? {
            startedAt: interactiveOf(interactiveBusyEngines[0])?.startedAt,
            headline: `${interactiveSelected.filter((e) => interactiveDoneEngines.includes(e)).length} / ${interactiveSelected.length} vidéos interactives prêtes`,
            live: `En cours : ${interactiveBusyEngines.map((e) => ENGINE_LABEL[e]).join(', ')}. Cela peut prendre plusieurs minutes.`,
            percent: Math.round(
              interactiveSelected.reduce(
                (sum, e) =>
                  sum +
                  (interactiveBusyEngines.includes(e)
                    ? interactiveView(e).percent
                    : interactiveDoneEngines.includes(e) || interactiveFailed.includes(e)
                      ? 100
                      : 0),
                0,
              ) / interactiveSelected.length,
            ),
          }
        : interactiveView(interactiveBusyEngines[0]);
  const interactiveLinkClass = interactiveDoneEngines.length > 1 ? 'button secondary' : 'button';
  // Téléchargements des ZIP terminés, puis détails techniques et coût de chaque moteur.
  const interactiveResults =
    interactiveDoneEngines.length === 0 ? null : (
      <>
        <div className="actions">
          {interactiveDoneEngines.map((e) => (
            <a key={e} className={interactiveLinkClass} href={interactiveFileUrl(jobId, e)} download>
              {interactiveDoneEngines.length > 1 ? `Télécharger ${ENGINE_LABEL[e]} (ZIP)` : 'Télécharger la vidéo interactive (ZIP)'}
            </a>
          ))}
        </div>
        {interactiveDoneEngines.map((e) => {
          const entry = interactiveStatus[e];
          const label = ENGINE_LABEL[e];
          return (
            <details key={e} className="ready-details">
              <summary>{interactiveDoneEngines.length > 1 ? `Détails techniques et coût · ${label}` : 'Détails techniques et coût'}</summary>
              <dl className="video-stats">
                <dt>Temps de génération</dt>
                <dd>{entry.interactive?.durationMs !== undefined ? formatDuration(entry.interactive.durationMs) : '–'}</dd>
                <dt>Coût {label}</dt>
                <dd>{aiu(entry.usage.aiu)} AIU</dd>
                <dt>Appels au modèle</dt>
                <dd>{count(entry.usage.calls)}</dd>
              </dl>
            </details>
          );
        })}
      </>
    );
  const interactiveErrors = interactiveFailed.map((e) => (
    <p key={e} className="alert" role="alert">
      {interactiveOf(e)?.error ?? `La génération interactive ${ENGINE_LABEL[e]} a échoué.`}
    </p>
  ));
  const agents: Record<GenEngine, { state: HyperframesState | null; events: HyperframesEvent[]; usage: VideoUsage }> = {
    hyperframes: { state: hf, events: hfStatus.events, usage: hfStatus.usage },
    brag: { state: brag, events: bragStatus.events, usage: bragStatus.usage },
    raea: { state: raea, events: raeaStatus.events, usage: raeaStatus.usage },
  };
  const selectedEngines: GenEngine[] = engine === 'all' ? AGENT_ENGINES : [engine];
  const doneEngines = AGENT_ENGINES.filter((e) => agents[e].state?.status === 'done');
  const busyEngines = AGENT_ENGINES.filter((e) => agents[e].state?.status === 'rendering');
  const failedEngines = selectedEngines.filter((e) => agents[e].state?.status === 'error');
  const agentBusy = busyEngines.length > 0;
  const videoDone = video?.status === 'done';
  const generationBusy = rendering || agentBusy || interactiveRendering;
  const videoRendering = video?.status === 'rendering';
  const frames = video?.frames ?? 0;
  const frame = Math.min(video?.frame ?? 0, frames);
  const percent = frames ? Math.round((frame / frames) * 100) : 0;
  // Résultats des moteurs agents terminés (un bouton de téléchargement par moteur).
  const agentSection = (linkClass: string) => {
    if (doneEngines.length === 0) return null;
    const several = doneEngines.length > 1;
    return (
      <>
        <div className="actions">
          {doneEngines.map((e) => (
            <a key={e} className={linkClass} href={AGENT_FILE_URL[e](jobId)} download>
              {several ? `Télécharger ${ENGINE_LABEL[e]} (MP4)` : 'Télécharger la vidéo (MP4)'}
            </a>
          ))}
        </div>
        {doneEngines.map((e) => {
          const { state, usage } = agents[e];
          const label = ENGINE_LABEL[e];
          return (
            <details key={e} className="ready-details">
              <summary>{several ? `Détails techniques et coût · ${label}` : 'Détails techniques et coût'}</summary>
              <dl className="video-stats">
                <dt>Temps de génération</dt>
                <dd>{state?.durationMs !== undefined ? formatDuration(state.durationMs) : '–'}</dd>
                <dt>Coût {label}</dt>
                <dd>{aiu(usage.aiu)} AIU</dd>
                <dt>Appels au modèle</dt>
                <dd>{count(usage.calls)}</dd>
              </dl>
              <p className="muted small">Vidéo produite avec {label} à partir des scènes, sans voix ni musique.</p>
            </details>
          );
        })}
      </>
    );
  };

  const legacyVideoSection = videoDone && (
    <>
      <div className="actions">
        <a className="button secondary" href={videoFileUrl(jobId)} download>
          Télécharger l’ancienne vidéo (MP4)
        </a>
      </div>
      <details className="ready-details">
        <summary>Détails de la génération précédente</summary>
        <dl className="video-stats">
          <dt>Appels au modèle</dt><dd>{count(status.usage.calls)}</dd>
          <dt>Tokens (entrée / sortie)</dt>
          <dd>{count(status.usage.inputTokens)} / {count(status.usage.outputTokens)}</dd>
          <dt>Coût</dt><dd>{aiu(status.usage.aiu)} AIU</dd>
        </dl>
        <p className="muted small">Le rendu direct n'utilise pas d'IA : le coût correspond au storyboard et aux maquettes.</p>
      </details>
    </>
  );
  const legacyInteractiveSection = !hasInteractive && interactiveStatus.hyperframes.interactive?.status === 'done' && (
    <div className="actions">
      <a className="button secondary" href={interactiveFileUrl(jobId, 'hyperframes')} download>
        Télécharger l’ancienne version interactive (ZIP)
      </a>
    </div>
  );

  const busyAgent = busyEngines[0];
  const agentPhase = busyAgent ? agents[busyAgent].events.reduce((n, e) => (e.type === 'phase' ? Math.max(n, e.id) : n), 0) : 0;
  const progress: GenerationView | null = interactiveProgress
    ? interactiveProgress
    : agentBusy
      ? engine === 'all'
        ? {
            startedAt: agents[busyAgent].state?.startedAt,
            headline: `${doneEngines.length} / ${AGENT_ENGINES.length} vidéos prêtes`,
            live: `En cours : ${busyEngines.map((e) => ENGINE_LABEL[e]).join(', ')}. Cela peut prendre plusieurs minutes.`,
            percent: Math.round(((doneEngines.length + failedEngines.length) / AGENT_ENGINES.length) * 100),
          }
        : {
            startedAt: agents[busyAgent].state?.startedAt,
            headline: agentPhase > 0 ? `Étape ${agentPhase} / ${HF_PHASES.length} : ${HF_PHASES[agentPhase - 1]}` : 'Démarrage…',
            live:
              agentPhase > 0
                ? `La vidéo est en cours de composition : ${HF_PHASES[agentPhase - 1]}. Cela peut prendre plusieurs minutes.`
                : 'La vidéo est en cours de composition. Cela peut prendre plusieurs minutes.',
            percent: Math.round((Math.max(agentPhase - 1, 0) / HF_PHASES.length) * 100),
            steps: HF_PHASES.map((name, i) => ({
              label: name,
              state: i + 1 < agentPhase ? 'done' : i + 1 === agentPhase ? 'current' : 'todo',
            })),
          }
      : videoRendering
        ? {
            startedAt: video?.startedAt,
            headline: frames ? `Image ${count(frame)} sur ${count(frames)}` : 'Préparation du rendu…',
            live: 'Rendu de la vidéo en cours.',
            percent,
          }
        : null;

  const agentErrors = failedEngines.map((e) => (
    <p key={e} className="alert" role="alert">
      {agents[e].state?.error ?? `La génération de la vidéo ${ENGINE_LABEL[e]} a échoué.`}
    </p>
  ));

  if (!hasInteractive && doneEngines.length > 0 && !generationBusy) {
    return (
      <section className="panel">
        <h2>Vidéo prête</h2>
        <p className="muted small">Vidéo (MP4), sans voix ni musique.</p>
        {agentSection('button')}
        {agentErrors}
        {legacyVideoSection}
        {legacyInteractiveSection}
        <div className="actions">
          <Button appearance="secondary" onClick={onBack}>
            Retour au storyboard
          </Button>
        </div>
      </section>
    );
  }

  if (hasInteractive && interactiveDoneEngines.length > 0 && !generationBusy) {
    return (
      <section className="panel ready-panel">
        <h2>Vidéo interactive prête</h2>
        <p className="muted small">{sceneSummary}</p>
        <p className="muted small">Décompressez le ZIP puis ouvrez index.html pour lire la vidéo et choisir votre parcours.</p>
        {interactiveResults}
        {interactiveErrors}
        <div className="actions">
          <Button appearance="secondary" onClick={onBack}>
            Retour au storyboard
          </Button>
        </div>
        {legacyVideoSection}
        {legacyInteractiveSection}
      </section>
    );
  }

  return (
    <section className={`panel recap-panel${generationBusy && !showRecap ? ' recap-panel--compact' : ''}`}>
      <h2>{generationBusy ? 'Génération en cours' : (hasInteractive ? interactiveFailed.length > 0 : failedEngines.length > 0) ? 'Échec de la génération' : 'Récapitulatif'}</h2>
      {video?.status === 'error' && (
        <p className="alert" role="alert">
          {video.error ?? 'Le rendu a échoué.'}
        </p>
      )}
      {progress && <GenerationProgress {...progress} />}
      {generationBusy && (
        <div className="actions">
          <Button appearance="secondary" className="gen-toggle" aria-expanded={showRecap} onClick={() => setShowRecap((v) => !v)}>
            {showRecap ? 'Masquer le récapitulatif' : 'Relire le récapitulatif'}
          </Button>
        </div>
      )}
      {(!generationBusy || showRecap) && (
      <>
      <div className="recap-tabs" role="tablist" aria-label="Affichage du récapitulatif" onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const views = ['arbre', 'liste', 'chemins'] as const;
        const step = e.key === 'ArrowRight' ? 1 : -1;
        const next = views[(views.indexOf(recapView) + step + views.length) % views.length];
        setRecapView(next);
        document.getElementById(`recap-tab-${next}`)?.focus();
      }}>
        <button
          type="button"
          role="tab"
          id="recap-tab-arbre"
          aria-selected={recapView === 'arbre'}
          aria-controls="recap-panel-view"
          tabIndex={recapView === 'arbre' ? 0 : -1}
          onClick={() => setRecapView('arbre')}
        >
          <i className="fa-solid fa-diagram-project" aria-hidden="true" /> Arbre
        </button>
        <button
          type="button"
          role="tab"
          id="recap-tab-liste"
          aria-selected={recapView === 'liste'}
          aria-controls="recap-panel-view"
          tabIndex={recapView === 'liste' ? 0 : -1}
          onClick={() => setRecapView('liste')}
        >
          <i className="fa-solid fa-list" aria-hidden="true" /> Liste
        </button>
        <button
          type="button"
          role="tab"
          id="recap-tab-chemins"
          aria-selected={recapView === 'chemins'}
          aria-controls="recap-panel-view"
          tabIndex={recapView === 'chemins' ? 0 : -1}
          onClick={() => setRecapView('chemins')}
        >
          <i className="fa-solid fa-route" aria-hidden="true" /> Parcours
        </button>
      </div>
      <div id="recap-panel-view" role="tabpanel" aria-labelledby={`recap-tab-${recapView}`} className="recap-tabpanel">
        {recapView === 'arbre' && <RecapTree storyboard={storyboard} />}
        {recapView === 'chemins' && <RecapPaths storyboard={storyboard} />}
        {recapView === 'liste' && (
      <ol className="video-recap">
        {storyboard.scenes.map((s) => {
          const interactive = s.type === 'interactive';
          return (
            <li key={s.id} className="recap-scene">
              <div className="recap-head">
                <strong>{s.titre}</strong>
                <span className="muted small">{seconds(s.duree)}</span>
                {interactive && <span className="recap-badge">Choix</span>}
              </div>
              <div className="recap-bar" aria-hidden="true">
                <span style={{ width: `${totalSeconds ? (s.duree / totalSeconds) * 100 : 0}%` }} />
              </div>
              {s.description.length > DESCRIPTION_PREVIEW ? (
                <details className="recap-desc">
                  <summary className="small">{s.description.slice(0, DESCRIPTION_PREVIEW).trimEnd()}…</summary>
                  <p className="small">{s.description}</p>
                </details>
              ) : (
                <p className="small">{s.description}</p>
              )}
              {interactive && s.choix && s.choix.length > 0 && (
                <ul className="recap-branches" aria-label="Embranchements de la scène">
                  {s.choix.map((c, i) => (
                    <li key={i} className="recap-branch">
                      <span className="recap-branch-label">{c.libelle}</span>
                      <span className="recap-branch-arrow" aria-hidden="true">→</span>
                      <span className="recap-branch-target">
                        {c.cible ? (storyboard.scenes.find((x) => x.id === c.cible)?.titre ?? 'cible introuvable') : 'non relié'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
       )}
      </div>
      </>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {agentErrors}
      {selectedEngines.filter((e) => agents[e].state).map((e) => (
        <AgentDetails key={e} hyperframes={agents[e].state} events={agents[e].events} label={engine === 'all' ? ENGINE_LABEL[e] : undefined} />
      ))}
      {interactiveErrors}
      {hasInteractive && interactiveResults}
      {legacyVideoSection}
      {!generationBusy && <VideoEnginePicker value={engine} onChange={setEngine} />}
      <div className="actions recap-actions">
        {!generationBusy && (
          <div className="generation-action">
            <Button onClick={launch} disabled={launching} aria-describedby="generation-notice">
              {launching ? 'Lancement…' : engine === 'all' ? 'Générer les 3' : 'Génération'}
            </Button>
            <p id="generation-notice" className="generation-notice small">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true" focusable="false">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v6M12 7v.5" />
              </svg>
              <span>{job.frozen ? 'Les scènes sont verrouillées.' : 'Les scènes seront verrouillées après le lancement.'}</span>
            </p>
          </div>
        )}
        <Button appearance="secondary" className="recap-back" onClick={onBack}>
          Retour au storyboard
        </Button>
      </div>
    </section>
  );
}
