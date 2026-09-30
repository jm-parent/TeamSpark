import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';

const WIPE = 0.85;

// Gère le rideau d'entrée/sortie ; `build` ajoute l'animation de contenu à la timeline.
export function useScene(duration: number, build: (tl: gsap.core.Timeline) => void) {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
      tl.to('.wipe-a', { scaleX: 0, duration: 0.7, ease: 'power3.inOut' }, 0)
        .to('.wipe-b', { scaleX: 0, duration: 0.7, ease: 'power3.inOut' }, 0.12);
      build(tl);
      tl.set('.wipe', { transformOrigin: '0% 50%' }, duration - WIPE)
        .to('.wipe-a', { scaleX: 1, duration: 0.7, ease: 'power3.inOut' }, duration - WIPE)
        .to('.wipe-b', { scaleX: 1, duration: 0.7, ease: 'power3.inOut' }, duration - WIPE + 0.12);
    }, root);
    return () => ctx.revert();
  }, []);

  return root;
}

export function Wipes() {
  return (
    <>
      <div className="wipe wipe-b" />
      <div className="wipe wipe-a" />
    </>
  );
}
