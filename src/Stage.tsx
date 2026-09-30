import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import gsap from 'gsap';

const W = 1920;
const H = 1080;
const fit = () => Math.min(window.innerWidth / W, window.innerHeight / H);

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
        </div>
        {children}
      </div>
    </div>
  );
}
