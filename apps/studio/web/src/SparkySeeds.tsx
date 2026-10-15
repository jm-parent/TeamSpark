import { useEffect, useRef } from 'react';
import { SEED_W, getSeedBodies, getSeedBody, getVacuum, onSeedsWake, pokeSeed, removeSeeds, saveSeeds, stepSeed, suckSeed, useSeeds, type Body } from './seedsStore';

const place = (el: HTMLElement, b: Body) => (el.style.transform = `translate(${b.x}px, ${-b.y}px) rotate(${b.rot}deg)`);

export default function SparkySeeds() {
  const { ids, eating, vacuum } = useSeeds();
  const els = useRef(new Map<number, HTMLElement>());
  const raf = useRef(0);

  // La boucle ne tourne que tant qu'une graine bouge ; les positions sont écrites directement dans le DOM.
  useEffect(() => {
    let last = 0;
    const tick = (now: number) => {
      const dt = last ? (now - last) / 1000 : 1 / 60;
      last = now;
      const max = Math.max(0, innerWidth - SEED_W);
      const vacuum = getVacuum();
      const out: number[] = [];
      let moving = false;
      for (const b of getSeedBodies()) {
        if (vacuum) {
          if (suckSeed(b, dt, vacuum, innerWidth)) out.push(b.id);
          moving = true;
        } else if (!b.rest) {
          stepSeed(b, dt, max);
          moving = moving || !b.rest;
        }
        const el = els.current.get(b.id);
        if (el) place(el, b);
      }
      if (out.length) removeSeeds(out);
      if (moving) raf.current = requestAnimationFrame(tick);
      else (raf.current = 0), (last = 0), saveSeeds();
    };
    const start = () => {
      if (!raf.current) raf.current = requestAnimationFrame(tick);
    };
    start();
    const off = onSeedsWake(start);
    return () => {
      off();
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, []);

  // Après un redimensionnement, les graines restent dans l'écran.
  useEffect(() => {
    const onResize = () => {
      const max = Math.max(0, innerWidth - SEED_W);
      for (const b of getSeedBodies()) {
        b.x = Math.min(b.x, max);
        const el = els.current.get(b.id);
        if (el) place(el, b);
      }
    };
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, []);

  const eaten = new Set(eating);
  return (
    <>
      {vacuum !== 0 && (
        <span className={`vacuum-nozzle ${vacuum > 0 ? 'right' : 'left'}`} aria-hidden="true">
          <i />
        </span>
      )}
      {ids.map((id) => (
        <span
          key={id}
          ref={(el) => {
            const b = getSeedBody(id);
            if (el && b) (els.current.set(id, el), place(el, b));
            else els.current.delete(id);
          }}
          className={`seed${eaten.has(id) ? ' eaten' : ''}`}
          style={{ animationDelay: `${((id * 37) % 12) / 10}s` }}
          aria-hidden="true"
          onPointerDown={(e) => pokeSeed(id, e.clientX)}
        />
      ))}
    </>
  );
}
