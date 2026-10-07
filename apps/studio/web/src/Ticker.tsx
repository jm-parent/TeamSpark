import { useEffect, useRef, useState } from 'react';

const noMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Compteur animé : glisse de la valeur affichée vers `value`.
export default function Ticker({ value, format = (n: number) => String(n) }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    if (noMotion()) {
      setShown(value);
      return;
    }
    const a = from.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min((t - t0) / 900, 1);
      from.current = a + (value - a) * (1 - (1 - p) ** 3);
      setShown(from.current);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <>{format(Math.round(shown))}</>;
}
