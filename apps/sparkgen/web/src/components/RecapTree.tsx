import { useMemo } from 'react';
import type { Storyboard } from '../api.ts';
import { buildTimelineNodes, isFinNode } from '../timelineGraph.ts';
import type { TimelineNode } from '../timelineGraph.ts';
import { useCanvasView } from '../useCanvasView.ts';
import { CanvasZoomControls } from './CanvasZoomControls.tsx';
import {
  KIND_LABEL,
  NODE_W,
  PORT_SIZE,
  curve,
  inputPoint,
  nodeHeight,
  outputPoint,
  outputY,
} from '../screens/StoryboardTimelineScreen.tsx';

// Hauteur d'une carte : une fin n'a ni durée ni ligne de sortie, la géométrie partagée s'en charge.
const cardHeight = (n: TimelineNode) => nodeHeight(n, false, false);

// Arbre des scènes en lecture seule : mêmes cartes et liens que la timeline, sans édition ni maquettes.
// Pas de barres de défilement : la vue se déplace au glisser, la molette ou le trackpad zooment, « Recentrer » recadre tout.
export function RecapTree({ storyboard }: { storyboard: Storyboard }) {
  const nodes = useMemo(
    () =>
      buildTimelineNodes(storyboard).map((n) =>
        // Une fin n'a pas de suite : pas de ligne « non reliée » ni de port de sortie.
        n.outputs.every((o) => o.target === null) ? { ...n, outputs: [] } : n,
      ),
    [storyboard],
  );
  const originX = Math.min(0, ...nodes.map((n) => n.position.x));
  const originY = Math.min(0, ...nodes.map((n) => n.position.y));
  const width = Math.max(480, ...nodes.map((n) => n.position.x + NODE_W + 40));
  const height = Math.max(240, ...nodes.map((n) => n.position.y + cardHeight(n) + 40));
  const view = useCanvasView({ width: width - originX, height: height - originY, origin: { x: originX, y: originY } }, { panOnCards: true });
  const { zoom, pan } = view;

  const labelOf = (id: string | null) => {
    if (id === null) return 'non reliée';
    const target = nodes.find((n) => n.id === id);
    if (!target) return 'cible introuvable';
    return target.kind === 'scene' ? target.scene.titre : target.sortie.titre;
  };

  const links = nodes.flatMap((n) =>
    n.outputs.flatMap((o, i) => {
      if (o.target === null) return [];
      const to = nodes.find((t) => t.id === o.target);
      if (!to) return [];
      const from = outputPoint(n, i, false, false);
      const into = inputPoint(to);
      const kind = n.kind === 'scene' && n.interactive ? 'tl-link-interactive' : 'tl-link-classic';
      return [{ key: `${n.id}-${o.key}`, d: curve(from, into), cls: kind }];
    }),
  );

  return (
    <div className="recap-tree-wrap">
      <CanvasZoomControls
        className="canvas-toolbar recap-tree-toolbar"
        zoom={zoom}
        onZoomIn={view.zoomIn}
        onZoomOut={view.zoomOut}
        onRecenter={view.recenter}
      />
      <div
        ref={view.viewportRef}
        className={`tl-viewport recap-tree${view.dragging ? ' is-dragging' : ''}`}
        role="region"
        tabIndex={0}
        aria-label="Arbre des scènes (lecture seule)"
        onPointerDown={view.viewportProps.onPointerDown}
        onPointerMove={view.viewportProps.onPointerMove}
        onPointerUp={view.viewportProps.onPointerUp}
        onPointerCancel={view.viewportProps.onPointerCancel}
      >
      <div className="tl-canvas" style={{ width, height, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
        <svg className="tl-links recap-tree-links" width={width} height={height} aria-hidden="true">
          {links.map((l) => (
            <path key={l.key} d={l.d} className={l.cls} />
          ))}
        </svg>
        {nodes.map((n) => {
          const variant = n.kind === 'sortie' || isFinNode(n) ? 'tl-sortie' : !n.scene.html ? 'tl-empty' : n.interactive ? 'tl-interactive' : 'tl-classic';
          const title = n.kind === 'scene' ? n.scene.titre : n.sortie.titre;
          const kind = n.kind === 'sortie' || isFinNode(n) ? KIND_LABEL.sortie : n.interactive ? 'Choix' : KIND_LABEL.classic;
          return (
            <div
              key={n.id}
              className={`tl-node tl-readonly ${variant}`}
              style={{ left: n.position.x, top: n.position.y, width: NODE_W, height: cardHeight(n) }}
            >
              <span className="tl-port tl-port-in" aria-hidden="true" />
              <div className="tl-node-head">
                <span className="tl-node-kind">{kind}</span>
                <span className="tl-node-title" title={title}>{title}</span>
              </div>
              {n.kind === 'scene' && !isFinNode(n) && (
                <div className="tl-node-meta"><span className="sr-only">Durée : </span>{n.scene.duree} s</div>
              )}
              {n.outputs.map((o) => (
                <div key={o.key} className="tl-row">
                  <span className="tl-choice-text" title={`${o.label} → ${labelOf(o.target)}`}>
                    <strong>{o.label}</strong> → {labelOf(o.target)}
                  </span>
                </div>
              ))}
              {n.outputs.map((o, i) => (
                <span
                  key={`port-${o.key}`}
                  className="tl-port tl-port-out"
                  style={{ top: outputY(n, i, false, false) - PORT_SIZE / 2 }}
                  aria-hidden="true"
                />
              ))}
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
}
