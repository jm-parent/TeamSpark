import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { positionFromPointer, stepPosition } from './slider';

interface Props {
  sourceSrc: string;
  videoSrc: string;
}

export function BeforeAfter({ sourceSrc, videoSrc }: Props) {
  const [position, setPosition] = useState(50);
  const dragging = useRef(false);
  const frame = useRef<HTMLDivElement>(null);

  const move = (clientX: number) => {
    const rect = frame.current?.getBoundingClientRect();
    if (rect) setPosition(positionFromPointer(clientX, rect));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    move(e.clientX);
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) move(e.clientX);
  };

  const onPointerUp = () => {
    dragging.current = false;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const next = stepPosition(position, e.key, e.shiftKey);
    if (next === null) return;
    e.preventDefault();
    setPosition(next);
  };

  const value = Math.round(position);

  return (
    <div
      ref={frame}
      className="before-after"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <img className="ba-source" src={sourceSrc} alt="Image d’origine (avant)" draggable={false} />
      <video
        className="ba-video"
        src={videoSrc}
        autoPlay
        loop
        muted
        playsInline
        style={{ clipPath: `inset(0 0 0 ${position}%)` }}
        aria-label="Photo animée (après)"
      />
      <div className="ba-line" style={{ left: `${position}%` }} aria-hidden="true" />
      <button
        type="button"
        role="slider"
        className="ba-handle"
        style={{ left: `${position}%` }}
        aria-label="Curseur avant/après"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={`${value} % après`}
        onKeyDown={onKeyDown}
      >
        ‹ ›
      </button>
      <span className="ba-tag ba-tag-before">Avant</span>
      <span className="ba-tag ba-tag-after">Après</span>
    </div>
  );
}
