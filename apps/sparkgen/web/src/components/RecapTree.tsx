import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import type { Storyboard } from '../api.ts';
import { buildTimelineNodes } from '../timelineGraph.ts';
import type { TimelineNode } from '../timelineGraph.ts';
import {
  KIND_LABEL,
  META_H,
  NODE_W,
  PORT_SIZE,
  curve,
  inputPoint,
  nodeHeight,
  outputPoint,
  outputY,
} from '../screens/StoryboardTimelineScreen.tsx';

// Une fin n'a pas de suite : ni sorties, ni durée affichée.
const isEndNode = (n: TimelineNode) => n.kind === 'sortie' || (!n.interactive && n.outputs.length === 0);
const cardHeight = (n: TimelineNode) => nodeHeight(n, false, false) - (n.kind === 'scene' && isEndNode(n) ? META_H : 0);

const ZOOM_MIN = 0.3;
const ZOOM_MAX = 1.5;
const ZOOM_STEP = 0.1;
// Sensibilité de la molette et du pincement trackpad (Ctrl + molette).
const WHEEL_SENSITIVITY = 0.0015;
// Marge entre le bord de la zone et les cartes à l'origine.
const ORIGIN = { x: 16, y: 16 };

// Arbre des scènes en lecture seule : mêmes cartes et liens que la timeline, sans édition ni maquettes.
// Pas de barres de défilement : la vue se déplace au glisser, la molette ou le trackpad zooment, « Recentrer » revient à l'origine.
export function RecapTree({ storyboard }: { storyboard: Storyboard }) {
  const nodes = useMemo(
    () =>
      buildTimelineNodes(storyboard).map((n) =>
        // Une fin n'a pas de suite : pas de ligne « non reliée » ni de port de sortie.
        n.outputs.every((o) => o.target === null) ? { ...n, outputs: [] } : n,
      ),
    [storyboard],
  );
  const viewportRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; pan: { x: number; y: number } } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState(ORIGIN);
  // Dernière valeur connue, lue par le listener natif de molette sans réabonnement.
  const latest = useRef({ zoom, pan });
  latest.current = { zoom, pan };
  const changeZoom = (delta: number) =>
    setZoom((z) => Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z + delta)) * 10) / 10);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    // Listener natif non passif : preventDefault bloque le défilement et le zoom du navigateur.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { zoom: z, pan: p } = latest.current;
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * Math.exp(-dy * WHEEL_SENSITIVITY)));
      if (next === z) return;
      const rect = vp.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const k = next / z;
      // Le point sous le curseur reste fixe pendant le zoom.
      const nextPan = { x: px - (px - p.x) * k, y: py - (py - p.y) * k };
      latest.current = { zoom: next, pan: nextPan };
      setZoom(next);
      setPan(nextPan);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, pan };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.classList.add('is-dragging');
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setPan({
      x: drag.current.pan.x + e.clientX - drag.current.x,
      y: drag.current.pan.y + e.clientY - drag.current.y,
    });
  };
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    e.currentTarget.classList.remove('is-dragging');
  };
  const recenter = () => setPan(ORIGIN);

  const width = Math.max(480, ...nodes.map((n) => n.position.x + NODE_W + 40));
  const height = Math.max(240, ...nodes.map((n) => n.position.y + cardHeight(n) + 40));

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
      const cls = n.kind === 'scene' && n.interactive ? 'tl-link-interactive' : 'tl-link-classic';
      return [{ key: `${n.id}-${o.key}`, d: curve(outputPoint(n, i, false, false), inputPoint(to)), cls }];
    }),
  );

  return (
    <div className="recap-tree-wrap">
      <div className="recap-tree-toolbar" role="toolbar" aria-label="Contrôles de l'arbre">
        <button type="button" onClick={() => changeZoom(-ZOOM_STEP)} disabled={zoom <= ZOOM_MIN} aria-label="Zoom arrière">−</button>
        <span className="recap-tree-zoom" aria-live="polite">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => changeZoom(ZOOM_STEP)} disabled={zoom >= ZOOM_MAX} aria-label="Zoom avant">+</button>
        <button type="button" onClick={recenter}>Recentrer</button>
      </div>
      <div
        ref={viewportRef}
        className="tl-viewport recap-tree"
        role="region"
        tabIndex={0}
        aria-label="Arbre des scènes (lecture seule)"
        style={{ backgroundPosition: `${pan.x}px ${pan.y}px` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
      <div className="recap-tree-pan" style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}>
      <div className="tl-canvas" style={{ width, height, zoom }}>
        <svg className="tl-links recap-tree-links" width={width} height={height} aria-hidden="true">
          {links.map((l) => (
            <path key={l.key} d={l.d} className={l.cls} />
          ))}
        </svg>
        {nodes.map((n) => {
          const isEnd = n.kind === 'sortie' || (!n.interactive && n.outputs.length === 0);
          const variant = isEnd ? 'tl-sortie' : !n.scene.html ? 'tl-empty' : n.interactive ? 'tl-interactive' : 'tl-classic';
          const title = n.kind === 'scene' ? n.scene.titre : n.sortie.titre;
          const kind = isEnd ? KIND_LABEL.sortie : n.interactive ? KIND_LABEL.interactive : KIND_LABEL.classic;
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
              {n.kind === 'scene' && !isEnd && <div className="tl-node-meta">Durée : {n.scene.duree} sec</div>}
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
    </div>
  );
}
