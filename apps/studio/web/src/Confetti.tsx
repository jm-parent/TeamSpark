import { useMemo } from 'react';

const COLORS = ['var(--accent)', 'var(--accent-hi)', 'var(--safran)', 'var(--azur)', 'var(--indigo-pastel)'];

// Rafale unique à l'arrivée du récapitulatif ; masquée par `prefers-reduced-motion`.
export default function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.5,
        dur: 1.8 + Math.random() * 1.4,
        drift: (Math.random() - 0.5) * 240,
        spin: (Math.random() - 0.5) * 900,
        color: COLORS[i % COLORS.length],
      })),
    [],
  );
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i
          key={i}
          style={{ left: `${b.left}%`, background: b.color, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, ['--dx' as string]: `${b.drift}px`, ['--rot' as string]: `${b.spin}deg` }}
        />
      ))}
    </div>
  );
}
