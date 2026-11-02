import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

export const ZOOM_MIN = 0.3;
export const ZOOM_MAX = 1.5;
export const ZOOM_STEP = 0.1;
// Sensibilité de la molette et du pincement trackpad (Ctrl + molette).
const WHEEL_SENSITIVITY = 0.0015;
// Marge entre le bord de la zone et les cartes à l'origine.
export const CANVAS_ORIGIN = { x: 16, y: 16 };
const FIT_PADDING = 24;
const FIT_ANIMATION_MS = 400;

type Point = { x: number; y: number };

// Zone sans barre de défilement : glisser déplace, molette ou trackpad zooment autour du curseur.
// Le contenu est cadré à l'ouverture et par « Recentrer ».
export function useCanvasView(
  content: { width: number; height: number; origin?: Point },
  { panOnCards = false }: { panOnCards?: boolean } = {},
) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef(content);
  contentRef.current = content;
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>(CANVAS_ORIGIN);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; pan: Point } | null>(null);
  // Dernière valeur connue, lue par les listeners natifs sans réabonnement.
  const latest = useRef({ zoom, pan });
  latest.current = { zoom, pan };
  const frame = useRef<number | null>(null);

  const cancelAnimation = () => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
  };
  useEffect(() => cancelAnimation, []);

  // Le point sous (px, py) reste fixe pendant le zoom.
  const zoomAt = (next: number, px: number, py: number) => {
    cancelAnimation();
    const { zoom: z, pan: p } = latest.current;
    if (next === z) return;
    const k = next / z;
    const nextPan = { x: px - (px - p.x) * k, y: py - (py - p.y) * k };
    latest.current = { zoom: next, pan: nextPan };
    setZoom(next);
    setPan(nextPan);
  };

  const stepZoom = (direction: 1 | -1) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const r = vp.getBoundingClientRect();
    const next = Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, latest.current.zoom + direction * ZOOM_STEP)) * 10) / 10;
    zoomAt(next, r.width / 2, r.height / 2);
  };

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    // Listener natif non passif : preventDefault bloque le défilement et le zoom du navigateur.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, latest.current.zoom * Math.exp(-dy * WHEEL_SENSITIVITY)));
      const rect = vp.getBoundingClientRect();
      zoomAt(next, e.clientX - rect.left, e.clientY - rect.top);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
    // zoomAt ne lit que des refs et des setters stables.
  }, []);

  // Cadrage du contenu dans la zone visible, centré. `origin` (≤ 0) : coin haut-gauche du contenu, pour les cartes placées à gauche ou en haut.
  const computeFit = (): { zoom: number; pan: Point } | null => {
    const vp = viewportRef.current;
    if (!vp) return null;
    const r = vp.getBoundingClientRect();
    const { width, height, origin = { x: 0, y: 0 } } = contentRef.current;
    const fit = Math.min((r.width - 2 * FIT_PADDING) / width, (r.height - 2 * FIT_PADDING) / height, 1);
    const z = Math.max(ZOOM_MIN, fit);
    const left = Math.max(CANVAS_ORIGIN.x, (r.width - width * z) / 2);
    const top = Math.max(CANVAS_ORIGIN.y, (r.height - height * z) / 2);
    return { zoom: z, pan: { x: left - origin.x * z, y: top - origin.y * z } };
  };

  const applyView = (zoomValue: number, panValue: Point) => {
    latest.current = { zoom: zoomValue, pan: panValue };
    setZoom(zoomValue);
    setPan(panValue);
  };

  const fitToContent = () => {
    const target = computeFit();
    if (target) applyView(target.zoom, target.pan);
  };

  // Glisse en douceur vers le cadrage (ease-out, ~400 ms).
  const animateToFit = () => {
    cancelAnimation();
    const target = computeFit();
    if (!target) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return applyView(target.zoom, target.pan);
    const from = latest.current;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / FIT_ANIMATION_MS);
      const e = 1 - Math.pow(1 - t, 3);
      const lerp = (a: number, b: number) => a + (b - a) * e;
      applyView(lerp(from.zoom, target.zoom), { x: lerp(from.pan.x, target.pan.x), y: lerp(from.pan.y, target.pan.y) });
      frame.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    frame.current = requestAnimationFrame(step);
  };

  useLayoutEffect(() => {
    fitToContent();
    // Cadrage à l'ouverture uniquement.
  }, []);

  // Sur la timeline, glisser une carte la déplace ; sur le récapitulatif (lecture seule), elle fait défiler la vue.
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const blocked = panOnCards ? '.tl-menu, button' : '.tl-node, .tl-menu, button';
    if (e.button !== 0 || (e.target as Element).closest(blocked)) return;
    cancelAnimation();
    drag.current = { x: e.clientX, y: e.clientY, pan: latest.current.pan };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    setPan({
      x: drag.current.pan.x + e.clientX - drag.current.x,
      y: drag.current.pan.y + e.clientY - drag.current.y,
    });
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
    setDragging(false);
  };

  return {
    viewportRef,
    zoom,
    pan,
    dragging,
    zoomIn: () => stepZoom(1),
    zoomOut: () => stepZoom(-1),
    recenter: animateToFit,
    viewportProps: {
      ref: viewportRef,
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
    },
  };
}
