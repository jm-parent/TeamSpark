import { useEffect, useRef } from 'react';

const GLYPHS = '0101010101{}<>/;:=+*|#';
const FONT_PX = 14;
const FRAME_MS = 1000 / 30;
const FADE = 'rgba(0, 0, 0, 0.08)';
const HEAD = '#d4ffd9';
const TRAIL = 'rgba(40, 255, 90, 0.85)';
const TAIL_PX = FONT_PX * 18;
const SPEED_MIN = 60;
const SPEED_RANGE = 120;

type Column = { y: number; speed: number };

const randomGlyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];

const newSpeed = () => SPEED_MIN + Math.random() * SPEED_RANGE;

export function MatrixRain() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !parent || !ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let columns: Column[] = [];
    let raf = 0;
    let last = 0;

    const paintStatic = () => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, width, height);
      columns.forEach((_, i) => {
        if (Math.random() > 0.4) return;
        const len = 3 + Math.floor(Math.random() * 10);
        const top = Math.floor(Math.random() * (height / FONT_PX)) * FONT_PX;
        for (let k = 0; k < len; k++) {
          ctx.fillStyle = k === 0 ? HEAD : TRAIL;
          ctx.globalAlpha = 1 - (k / len) * 0.8;
          ctx.fillText(randomGlyph(), i * FONT_PX, top + k * FONT_PX);
        }
      });
      ctx.globalAlpha = 1;
    };

    const draw = (dt: number) => {
      ctx.fillStyle = FADE;
      ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < columns.length; i++) {
        const col = columns[i];
        const x = i * FONT_PX;
        ctx.fillStyle = TRAIL;
        ctx.fillText(randomGlyph(), x, col.y - FONT_PX);
        ctx.fillStyle = HEAD;
        ctx.fillText(randomGlyph(), x, col.y);
        col.y += col.speed * dt;
        if (col.y > height + TAIL_PX) {
          col.y = -Math.random() * height * 0.5;
          col.speed = newSpeed();
        }
      }
    };

    const step = (now: number) => {
      const elapsed = now - last;
      if (elapsed < FRAME_MS) {
        raf = requestAnimationFrame(step);
        return;
      }
      last = now;
      draw(Math.min(elapsed, 100) / 1000);
      raf = requestAnimationFrame(step);
    };

    const start = () => {
      if (reduced || raf) return;
      last = performance.now();
      raf = requestAnimationFrame(step);
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const resize = () => {
      width = parent.clientWidth;
      height = parent.clientHeight;
      if (!width || !height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = `${FONT_PX}px ui-monospace, Consolas, monospace`;
      ctx.textBaseline = 'top';
      columns = Array.from({ length: Math.ceil(width / FONT_PX) }, () => ({
        y: -Math.random() * height,
        speed: newSpeed(),
      }));
      if (reduced) paintStatic();
      else ctx.fillRect(0, 0, width, height);
    };

    const visibility = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) start();
      else stop();
    });
    const sizing = new ResizeObserver(resize);

    visibility.observe(canvas);
    sizing.observe(parent);
    resize();
    start();

    return () => {
      stop();
      visibility.disconnect();
      sizing.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className="matrix-rain" aria-hidden="true" />;
}
