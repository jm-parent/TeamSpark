import { useEffect, useState } from 'react';
import { Mascot } from '../mascot/Mascot.tsx';
import type { MascotSignal } from '../mascot/mood.ts';
import { RecapTree } from '../components/RecapTree.tsx';
import { RecapPaths } from '../components/RecapPaths.tsx';
import {
  errorMessage,
  getHyperframes,
  getInteractive,
  getJob,
  getVideo,
  hyperframesFileUrl,
  interactiveFileUrl,
  startHyperframes,
  startInteractive,
  startVideo,
  videoFileUrl,
  type HyperframesEvent,
  type HyperframesState,
  type HyperframesStatus,
  type InteractiveState,
  type Job,
  type VideoStatus,
} from '../api.ts';

const POLL_MS = 1500;
// Au-delà de ce nombre de caractères, la description de scène est repliée dans le récapitulatif.
const DESCRIPTION_PREVIEW = 160;

const aiu = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const count = (n: number) => Math.round(n).toLocaleString('fr-FR');
const seconds = (s: number) => `${s} s`;

// Étapes HyperFrames, dans l'ordre (libellés côté serveur : hyperframes.mjs, HF_PHASE_LABELS).
const HF_PHASES = ['Composition', 'Vérification', 'Rendu'];

// Progression et journal de HyperFrames, repliés comme dans Studio. Ouvert seulement en cas d'erreur.
function HyperframesDetails({ hyperframes, events }: { hyperframes: HyperframesState | null; events: HyperframesEvent[] }) {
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
        <span>Détails HyperFrames</span> <span className="muted small">{label}</span>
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

// Storyboard interactif : un MP4 par segment, lecteur HTML et zip. Gère son propre état et son polling.
function InteractiveBlock({ jobId, primary = false }: { jobId: string; primary?: boolean }) {
  const [state, setState] = useState<InteractiveState | null>(null);
  const [planned, setPlanned] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rendering = state?.status === 'rendering';

  const refresh = () =>
    getInteractive(jobId).then((r) => {
      setState(r.interactive);
      setPlanned(r.segments);
    });

  useEffect(() => {
    refresh().catch((e) => setError(errorMessage(e)));
  }, [jobId]);

  useEffect(() => {
    if (!rendering) return;
    const id = setInterval(() => {
      refresh().catch(() => {});
    }, POLL_MS);
    return () => clearInterval(id);
  }, [jobId, rendering]);

  const launch = async () => {
    setBusy(true);
    setError(null);
    try {
      await startInteractive(jobId);
      await refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="interactive-block">
      {!rendering && state?.status !== 'done' && planned !== null && (
        <p className="muted small">
          {planned} segment{planned > 1 ? 's' : ''} à rendre. Le zip contient le lecteur HTML et les vidéos des segments.
        </p>
      )}
      {rendering && (
        <p className="muted small" role="status">
          Génération en cours
          {state?.segments ? ` : segment ${state.segment ?? 0} / ${state.segments}` : ''}…
        </p>
      )}
      {state?.status === 'error' && <p className="alert" role="alert">{state.error ?? 'La génération a échoué.'}</p>}
      {state?.status === 'done' && (
        <p className="muted small">
          {state.segments} segment(s){state.durationMs !== undefined ? ` · ${formatDuration(state.durationMs)}` : ''}
        </p>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="actions">
        {state?.status === 'done' && (
          <a className="button" data-tour="zip" href={interactiveFileUrl(jobId)} download>
            Télécharger le zip
          </a>
        )}
        <button
          type="button"
          className={primary && state?.status !== 'done' ? undefined : 'secondary'}
          onClick={launch}
          disabled={busy || rendering}
          data-tour="regen"
        >
          {busy
            ? 'Lancement…'
            : state?.status === 'done'
              ? 'Régénérer le storyboard interactif'
              : state?.status === 'error'
                ? 'Relancer le storyboard interactif'
                : 'Générer le storyboard interactif'}
        </button>
      </div>
    </div>
  );
}

// Récapitulatif, rendu puis résultat : la phase vient de l'état serveur (video.json et hyperframes.json), relu pendant le rendu.
export function VideoScreen({ jobId, onBack }: { jobId: string; onBack: () => void }) {
  const [job, setJob] = useState<Job | null>(null);
  const [status, setStatus] = useState<VideoStatus | null>(null);
  const [hfStatus, setHfStatus] = useState<HyperframesStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recapView, setRecapView] = useState<'arbre' | 'liste' | 'chemins'>('arbre');
  const [launching, setLaunching] = useState<'video' | 'hf' | null>(null);

  useEffect(() => {
    getJob(jobId).then(setJob).catch((e) => setError(errorMessage(e)));
    getVideo(jobId).then(setStatus).catch((e) => setError(errorMessage(e)));
    getHyperframes(jobId).then(setHfStatus).catch((e) => setError(errorMessage(e)));
  }, [jobId]);

  const rendering = status?.video?.status === 'rendering';
  const hfRendering = hfStatus?.hyperframes?.status === 'rendering';
  useEffect(() => {
    if (!rendering && !hfRendering) return;
    const id = setInterval(() => {
      if (rendering) getVideo(jobId).then(setStatus).catch(() => {});
      if (hfRendering) getHyperframes(jobId).then(setHfStatus).catch(() => {});
    }, POLL_MS);
    return () => clearInterval(id);
  }, [jobId, rendering, hfRendering]);

  const launch = async () => {
    setLaunching('video');
    setError(null);
    try {
      await startVideo(jobId);
      setStatus(await getVideo(jobId));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLaunching(null);
    }
  };

  const launchHyperframes = async () => {
    setLaunching('hf');
    setError(null);
    try {
      await startHyperframes(jobId);
      setHfStatus(await getHyperframes(jobId));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLaunching(null);
    }
  };

  if (!job?.storyboard || !status || !hfStatus) {
    return (
      <section className="panel">
        {error ? <p className="alert" role="alert">{error}</p> : <p>Chargement…</p>}
        <button type="button" className="secondary" onClick={onBack}>
          Retour au storyboard
        </button>
      </section>
    );
  }

  const { storyboard } = job;
  const totalSeconds = storyboard.scenes.reduce((n, s) => n + s.duree, 0);
  const video = status.video;
  const hf = hfStatus.hyperframes;
  const hfDone = hf?.status === 'done';
  const hfBusy = hf?.status === 'rendering';
  const videoDone = video?.status === 'done';
  const videoRendering = video?.status === 'rendering';
  const frames = video?.frames ?? 0;
  const frame = Math.min(video?.frame ?? 0, frames);
  const percent = frames ? Math.round((frame / frames) * 100) : 0;
  const videoSignal: MascotSignal =
    hfBusy || video?.status === 'rendering'
      ? 'working'
      : videoDone || hfDone
        ? 'done'
        : video?.status === 'error' || hf?.status === 'error'
          ? 'error'
          : 'idle';

  // Résultat HyperFrames (seul, ou en complément de la vidéo directe si elle est prête).
  const hfSection = (linkClass: string) => hfDone && (
    <>
      <h3>Vidéo HyperFrames</h3>
      <dl className="video-stats">
        <dt>Temps de génération</dt>
        <dd>{hf.durationMs !== undefined ? formatDuration(hf.durationMs) : '–'}</dd>
        <dt>Coût HyperFrames</dt>
        <dd>{aiu(hfStatus.usage.aiu)} AIU</dd>
        <dt>Appels au modèle</dt>
        <dd>{count(hfStatus.usage.calls)}</dd>
      </dl>
      <p className="muted small">Vidéo composée avec HyperFrames à partir des scènes, sans voix ni musique.</p>
      <div className="actions">
        <a className={linkClass} href={hyperframesFileUrl(jobId)} download>
          Télécharger la vidéo HyperFrames
        </a>
      </div>
    </>
  );

  if (hfBusy && !rendering) {
    return (
      <section className="panel">
        <Mascot signal={videoSignal} />
        <h2>Génération avec HyperFrames</h2>
        <p className="muted small" role="status">
          HyperFrames compose la vidéo à partir des scènes. Cela peut prendre plusieurs minutes. Vous pouvez quitter cet écran : il continue.
        </p>
        <HyperframesDetails hyperframes={hf} events={hfStatus.events} />
      </section>
    );
  }

  if (hfDone && !videoDone && !rendering) {
    return (
      <section className="panel">
        <Mascot signal={videoSignal} />
        <h2>Vidéo HyperFrames prête</h2>
        {hfSection('button')}
        <div className="actions">
          <button type="button" className="secondary" onClick={onBack}>
            Retour au storyboard
          </button>
        </div>
      </section>
    );
  }

  if (video?.status === 'done') {
    return (
      <section className="panel ready-panel">
        <Mascot signal={videoSignal} />
        <h2>Vidéo prête</h2>
        <p className="muted small">
          {storyboard.scenes.length} scène(s) · {seconds(totalSeconds)}
          {video.durationMs !== undefined ? ` · rendue en ${formatDuration(video.durationMs)}` : ''} · coût {aiu(status.usage.aiu)} AIU
        </p>
        <div className="ready-hero">
          <InteractiveBlock jobId={jobId} primary />
        </div>
        <div className="actions">
          <a className="button secondary" href={videoFileUrl(jobId)} download>
            Télécharger la vidéo
          </a>
          <button type="button" className="secondary" onClick={onBack}>
            Retour au storyboard
          </button>
        </div>
        {hfSection('button secondary')}
        <details className="ready-details">
          <summary>Détails de la génération</summary>
          <dl className="video-stats">
            <dt>Appels au modèle</dt>
            <dd>{count(status.usage.calls)}</dd>
            <dt>Tokens (entrée / sortie)</dt>
            <dd>
              {count(status.usage.inputTokens)} / {count(status.usage.outputTokens)}
            </dd>
          </dl>
          <p className="muted small">Le rendu de la vidéo n'utilise pas d'IA : le coût correspond au storyboard et aux maquettes.</p>
        </details>
      </section>
    );
  }

  return (
    <section className="panel recap-panel">
      <Mascot signal={videoSignal} />
      <h2>{video?.status === 'error' ? 'Échec du rendu' : 'Récapitulatif'}</h2>
      {video?.status === 'error' && (
        <p className="alert" role="alert">
          {video.error ?? 'Le rendu a échoué.'}
        </p>
      )}
      {!video && (
        <p className="muted small">
          {storyboard.scenes.length} scène(s) · {seconds(totalSeconds)}. Le storyboard sera figé au lancement.
        </p>
      )}
      {videoRendering ? (
        <div className="recap-progress">
          <div className="meter-head">
            <div>
              <b>Avancement global</b>
              <small role="status">{frames ? `Image ${count(frame)} sur ${count(frames)} en cours` : 'Préparation du rendu…'}</small>
            </div>
            <strong>{percent}%</strong>
          </div>
          <div className="meter" role="progressbar" aria-label="Avancement du rendu" aria-valuemin={0} aria-valuemax={frames || 1} aria-valuenow={frame}>
            <i style={{ width: `${percent}%` }} />
          </div>
          <p className="muted small">Le rendu peut prendre plusieurs minutes. Vous pouvez quitter cet écran : il continue.</p>
        </div>
      ) : (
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
          <i className="fa-solid fa-route" aria-hidden="true" /> Chemins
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
      {hf?.status === 'error' && (
        <p className="alert" role="alert">
          HyperFrames : {hf.error ?? 'la génération a échoué.'}
        </p>
      )}
      {hf && <HyperframesDetails hyperframes={hf} events={hfStatus.events} />}
      <InteractiveBlock jobId={jobId} />
      <div className="actions recap-actions">
        <button type="button" onClick={launch} disabled={launching !== null || videoRendering}>
          {launching === 'video'
            ? 'Lancement…'
            : video?.status === 'error'
              ? 'Relancer la génération de la vidéo'
              : 'Lancer la génération de la vidéo'}
        </button>
        <button type="button" className="secondary" onClick={launchHyperframes} disabled={launching !== null}>
          {launching === 'hf'
            ? 'Lancement…'
            : hf?.status === 'error'
              ? 'Relancer avec HyperFrames'
              : 'Générer avec HyperFrames'}
        </button>
        <button type="button" className="secondary recap-back" onClick={onBack}>
          Retour au storyboard
        </button>
      </div>
    </section>
  );
}
