import { useRef, useState, type PointerEvent } from 'react';
import { IconButton } from '@sparks/ui/IconButton';
import { dragToRect, type Rect } from './tourReview';

type Point = { x: number; y: number };
type Props = { src: string; blurs: Rect[]; onAdd: (r: Rect) => void; onRemove: (index: number) => void };

const pct = (r: Rect) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });

export default function BlurPicker({ src, blurs, onAdd, onRemove }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: Point; to: Point }>();

  const point = (e: PointerEvent): Point => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const size = () => {
    const r = box.current!.getBoundingClientRect();
    return { width: r.width, height: r.height };
  };
  const live = drag && dragToRect(drag.from, drag.to, size());

  return (
    <div
      ref={box}
      className="blur-picker"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = point(e);
        setDrag({ from: p, to: p });
      }}
      onPointerMove={(e) => drag && setDrag({ from: drag.from, to: point(e) })}
      onPointerUp={(e) => {
        const r = drag && dragToRect(drag.from, point(e), size());
        setDrag(undefined);
        if (r) onAdd(r);
      }}
      onPointerCancel={() => setDrag(undefined)}
    >
      <img src={src} alt="" draggable={false} />
      {blurs.map((r, i) => (
        <span key={i} className="blur-box" style={pct(r)}>
          <IconButton type="button" appearance="ghost" aria-label="Retirer cette zone floutée" onPointerDown={(e) => e.stopPropagation()} onClick={() => onRemove(i)}>✕</IconButton>
        </span>
      ))}
      {live && <span className="blur-box live" style={pct(live)} />}
    </div>
  );
}