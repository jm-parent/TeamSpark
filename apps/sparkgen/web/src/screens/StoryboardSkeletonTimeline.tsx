import { useEffect, useState, type ReactNode } from 'react';
import { KIND_LABEL, NODE_W } from './StoryboardTimelineScreen.tsx';
import { defaultPosition } from '../timelineGraph.ts';

// Trois scènes et le nœud Fin, comme la timeline d'un storyboard type (image de référence du parcours).
const SKELETON_SCENES = 3;
// Hauteurs des cartes calées sur nodeHeight : scène avec miniature (44 + 24 + 28 + 124 + 10 + 6), fin sans ligne de sortie (44 + 6).
const SCENE_H = 236;
const FIN_H = 50;
const CANVAS = { width: 1280, height: 480 };

const scenes = Array.from({ length: SKELETON_SCENES }, (_, i) => defaultPosition(i));
const fin = defaultPosition(SKELETON_SCENES);

// Timeline en lecture seule : elle s'affiche dès le choix du design, avant l'arrivée du storyboard.
export function StoryboardSkeletonTimeline({ statusSlot }: { statusSlot: ReactNode }) {
  return (
    <section className="panel tl-screen" aria-busy="true" aria-label="Storyboard en cours de rédaction">
      <div className="tl-body">
        <div className="tl-viewport tl-skeleton-view">
          <div className="tl-top-dock">{statusSlot}</div>
          <div className="tl-legend" aria-hidden="true">
            <span><i className="tl-swatch tl-swatch-classic" /> Scène</span>
            <span><i className="tl-swatch tl-swatch-interactive" /> Interaction</span>
            <span><i className="tl-swatch tl-swatch-sortie" /> Fin</span>
          </div>
          <div className="tl-canvas" style={{ width: CANVAS.width, height: CANVAS.height }}>
            {scenes.map((position, i) => (
              <div
                key={i}
                className="tl-node tl-empty tl-skeleton"
                style={{ left: position.x, top: position.y, width: NODE_W, height: SCENE_H }}
              >
                <div className="tl-node-head">
                  <span className="tl-node-kind">{KIND_LABEL.classic}</span>
                  <span className="tl-skeleton-bar tl-skeleton-title" />
                </div>
                <div className="tl-node-meta">
                  <span className="tl-skeleton-bar tl-skeleton-short" />
                </div>
                <div className="tl-skeleton-toggle">
                  <span className="tl-skeleton-bar tl-skeleton-short" />
                </div>
                <div className="tl-skeleton-thumb">
                  <span className="tl-skeleton-bar" />
                </div>
              </div>
            ))}
            <div
              className="tl-node tl-sortie tl-skeleton"
              style={{ left: fin.x, top: fin.y, width: NODE_W, height: FIN_H }}
            >
              <div className="tl-node-head">
                <span className="tl-node-kind">{KIND_LABEL.sortie}</span>
                <span className="tl-skeleton-bar tl-skeleton-title" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const STEPS = ['Plan du storyboard', 'Maquettes des scènes', 'Vidéo'];

// Tant que le storyboard n'existe pas, seul le plan est en cours : la première étape est active.
export function StoryboardProgress({ logText, error, action }: { logText?: string; error?: string; action: ReactNode }) {
  const [startedAt] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);

  return (
    <div className="sb-progress" role="status" aria-live="polite">
      <strong>Rédaction du storyboard</strong>
      <ol className="sb-progress-steps">
        {STEPS.map((label, i) => (
          <li key={label} className={i === 0 ? 'current' : undefined} aria-current={i === 0 ? 'step' : undefined}>
            <span className="sb-progress-dot" aria-hidden="true" />
            {label}
          </li>
        ))}
      </ol>
      <span className="muted small">{seconds} s</span>
      {logText && <span className="muted small sb-progress-log">{logText}</span>}
      {error && <span className="alert" role="alert">{error}</span>}
      {action}
    </div>
  );
}
