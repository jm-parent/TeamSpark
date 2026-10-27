import { ZOOM_MIN, ZOOM_MAX } from '../useCanvasView.ts';

// Contrôles de zoom partagés par la timeline et le récapitulatif.
export function CanvasZoomControls({
  zoom,
  onZoomIn,
  onZoomOut,
  onRecenter,
  className = 'canvas-toolbar',
}: {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onRecenter: () => void;
  className?: string;
}) {
  return (
    <div className={className} role="toolbar" aria-label="Contrôles de l'arbre">
      <button type="button" onClick={onZoomOut} disabled={zoom <= ZOOM_MIN} aria-label="Zoom arrière">−</button>
      <span className="canvas-zoom" aria-live="polite">{Math.round(zoom * 100)}%</span>
      <button type="button" onClick={onZoomIn} disabled={zoom >= ZOOM_MAX} aria-label="Zoom avant">+</button>
      <button type="button" onClick={onRecenter}>Recentrer</button>
    </div>
  );
}
