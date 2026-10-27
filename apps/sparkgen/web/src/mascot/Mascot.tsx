import { useEffect, useRef, useState } from 'react';
import { CircleFriendAvatar } from './CircleFriendAvatar.tsx';
import { moodFor, type MascotSignal } from './mood.ts';
import { initialRoam, ROAM_MARGIN, stepRoam, type Roam } from './roam.ts';

type Props = { signal: MascotSignal; size?: number; message?: string; inline?: boolean };

// Mascotte qui marche en bas de l'écran, bulle au-dessus d'elle. Immobile si l'utilisateur réduit les animations.
// `inline` : version posée dans un panneau, sans déplacement, avec un message personnalisé.
export function Mascot({ signal, size = 56, message: messageOverride, inline = false }: Props) {
  const mood = moodFor(signal);
  const { state } = mood;
  const message = messageOverride ?? mood.message;
  const [facing, setFacing] = useState<1 | -1>(1);
  const walker = useRef<HTMLDivElement>(null);
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const el = walker.current;
    if (still || inline || !el) return;
    let roam: Roam = initialRoam();
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100);
      last = now;
      const maxX = Math.max(0, window.innerWidth - size - 2 * ROAM_MARGIN);
      const prevDir = roam.dir;
      roam = stepRoam(roam, dt, maxX, Math.random);
      // Déplacement direct sur le DOM : pas de re-rendu React à chaque image.
      el.style.transform = `translateX(${roam.x}px)`;
      if (roam.dir !== prevDir) setFacing(roam.dir);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [size, still, inline]);

  return (
    <div
      ref={walker}
      className={`mascot-walker${still ? ' mascot-still' : ''}${inline ? ' mascot-inline' : ''}`}
      aria-hidden={message === null}
    >
      {message && (
        <p className="mascot-bubble" role="status">
          {message}
        </p>
      )}
      <CircleFriendAvatar state={state} size={size} flip={facing < 0} />
    </div>
  );
}

