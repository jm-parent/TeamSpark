import { IconButton } from '@sparks/ui/IconButton';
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
      <IconButton type="button" appearance="ghost" size="small" density="dense" onClick={onZoomOut} disabled={zoom <= ZOOM_MIN} aria-label="Zoom arrière">−</IconButton>
      <span className="canvas-zoom" aria-live="polite">{Math.round(zoom * 100)}%</span>
      <IconButton type="button" appearance="ghost" size="small" density="dense" onClick={onZoomIn} disabled={zoom >= ZOOM_MAX} aria-label="Zoom avant">+</IconButton>
      <button type="button" onClick={onRecenter}>Recentrer</button>
    </div>
  );
}
