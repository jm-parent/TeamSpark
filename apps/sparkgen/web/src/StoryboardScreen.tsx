import { Fragment } from 'react';
import { cancelJob, type Scene, type Storyboard } from './api.ts';
import { ScenePreview } from './ScenePreview.tsx';
import { useJob } from './useJob.ts';

// Seules les couleurs hexadécimales sont rendues : une valeur CSS libre venue de l'IA (ex. url(...)) ne doit pas atteindre le style.
const HEX = /^#[0-9a-f]{3,8}$/i;

function Arrow() {
  return (
    <svg className="arrow" viewBox="0 0 64 32" aria-hidden="true">
      <path d="M2 11h34V3l26 13-26 13v-8H2z" />
    </svg>
  );
}

function SceneCard({ scene, index, generating }: { scene: Scene; index: number; generating: boolean }) {
  return (
    <article className="scene">
      <div className="preview">
        {scene.html ? (
          <ScenePreview html={scene.html} title={scene.titre} />
        ) : (
          <div className={generating ? 'preview-placeholder loading' : 'preview-placeholder'}>
            {generating ? 'Maquette en cours…' : 'Maquette indisponible'}
          </div>
        )}
        <span className="duration-badge">durée {scene.duree} sec</span>
      </div>
      <div className="caption">
        <h3>
          {index + 1}. {scene.titre}
        </h3>
        <p>{scene.description}</p>
        <p className="muted small">
          <strong>Animation :</strong> {scene.animation}
        </p>
      </div>
    </article>
  );
}

function ThemeBar({ storyboard }: { storyboard: Storyboard }) {
  const { theme, scenes } = storyboard;
  const total = scenes.reduce((sum, s) => sum + s.duree, 0);
  return (
    <div className="theme-bar">
      <span className="swatches" aria-hidden="true">
        {theme.couleurs.filter((c) => HEX.test(c)).map((c) => (
          <i key={c} style={{ background: c }} />
        ))}
      </span>
      <span>
        <strong>Thème : {theme.nom}</strong> <span className="muted">— {theme.ambiance}</span>
      </span>
      <span className="spacer" />
      <span className="muted">
        {scenes.length} scènes · {total} s
      </span>
    </div>
  );
}

export function StoryboardScreen({ jobId, onBack }: { jobId: string; onBack: () => void }) {
  const { job, error } = useJob(jobId);
  const storyboard = job?.storyboard;
  const finished = !!job && job.status !== 'queued' && job.status !== 'running';
  const lastLog = [...(job?.events ?? [])].reverse().find((e) => e.type === 'log' || e.type === 'warning');

  // Quitter pendant la génération l'annule : sinon elle continuerait en tâche de fond. Sans effet si le job est terminé.
  const leave = async () => {
    if (!finished) await cancelJob(jobId).catch(() => {});
    onBack();
  };

  const back = (
    <div className="app-toolbar">
      <button type="button" className="secondary" onClick={leave}>
        ← Modifier le script
      </button>
      {!finished && (
        <button type="button" className="secondary" onClick={leave}>
          Annuler la génération
        </button>
      )}
    </div>
  );

  if (finished && job.status !== 'done' && !storyboard) {
    return (
      <>
        {back}
        <section className="panel">
          <p className="alert" role="alert">
            {job.status === 'cancelled' ? 'Génération annulée.' : (job.error ?? 'La génération a échoué.')}
          </p>
        </section>
      </>
    );
  }

  if (!storyboard) {
    return (
      <>
        {back}
        <section className="panel">
          <p>Rédaction du storyboard…</p>
          {lastLog && 'text' in lastLog && <p className="muted small">{lastLog.text}</p>}
          {error && <p className="alert" role="alert">{error}</p>}
        </section>
      </>
    );
  }

  const ready = storyboard.scenes.filter((s) => s.html).length;
  return (
    <>
      {back}
      <ThemeBar storyboard={storyboard} />
      {!finished && (
        <p className="muted small" role="status">
          Maquettes : {ready} / {storyboard.scenes.length}
        </p>
      )}
      {job?.status === 'error' && <p className="alert" role="alert">{job.error ?? 'La génération a échoué.'}</p>}
      {job?.status === 'cancelled' && <p className="alert" role="alert">Génération annulée : les maquettes restantes ne seront pas créées.</p>}
      <ol className="flow">
        {storyboard.scenes.map((scene, i) => (
          <Fragment key={scene.id}>
            {i > 0 && (
              <li className="flow-arrow" aria-hidden="true">
                <Arrow />
              </li>
            )}
            <li>
              <SceneCard scene={scene} index={i} generating={!finished} />
            </li>
          </Fragment>
        ))}
      </ol>
    </>
  );
}
