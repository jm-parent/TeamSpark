import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import gsap from 'gsap';

const W = 1920;
const H = 1080;
const fit = () => Math.min(window.innerWidth / W, window.innerHeight / H);
const SPARKS = Array.from({ length: 14 }, (_, i) => ({ left: (i * 137) % 100, delay: -((i * 3.7) % 16), dur: 14 + (i % 5) * 3 }));

// Scène fixe 1920x1080 mise à l'échelle pour n'importe quelle résolution de TV.
export default function Stage({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(fit);
  const bg = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const onResize = () => setScale(fit());
    window.addEventListener('resize', onResize);
    const ctx = gsap.context(() => {
      gsap.to('.beam-1', { x: 500, y: 120, scale: 1.2, duration: 14, ease: 'sine.inOut', repeat: -1, yoyo: true });
      gsap.to('.beam-2', { x: -450, y: -100, scale: 0.9, duration: 18, ease: 'sine.inOut', repeat: -1, yoyo: true });
    }, bg);
    return () => {
      window.removeEventListener('resize', onResize);
      ctx.revert();
    };
  }, []);

  return (
    <div className="viewport">
      <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
        <div className="backdrop" ref={bg}>
          <div className="beam beam-1" />
          <div className="beam beam-2" />
          {SPARKS.map((s, i) => (
            <i key={i} className="spark" style={{ left: `${s.left}%`, animationDelay: `${s.delay}s`, animationDuration: `${s.dur}s` }} />
          ))}
        </div>
        {children}
      </div>
    </div>
  );
}
