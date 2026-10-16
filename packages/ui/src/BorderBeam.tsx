import { motion, type MotionStyle, type Transition } from 'motion/react';
import { cn } from './cn';

// Magic UI : faisceau lumineux qui fait le tour du conteneur (à placer dans un parent `relative`).
export default function BorderBeam({
  size = 60,
  duration = 8,
  delay = 0,
  colorFrom = 'var(--accent-hi)',
  colorTo = 'var(--azur)',
  borderWidth = 1.5,
  className,
  style,
  transition,
}: {
  size?: number;
  duration?: number;
  delay?: number;
  colorFrom?: string;
  colorTo?: string;
  borderWidth?: number;
  className?: string;
  style?: MotionStyle;
  transition?: Transition;
}) {
  return (
    <div
      className="pointer-events-none absolute inset-0 rounded-[inherit] border-transparent [mask-clip:padding-box,border-box] [mask-composite:intersect] [mask-image:linear-gradient(transparent,transparent),linear-gradient(#000,#000)]"
      style={{ borderWidth, borderStyle: 'solid' }}
    >
      <motion.div
        className={cn('absolute aspect-square bg-gradient-to-l from-[var(--beam-from)] via-[var(--beam-to)] to-transparent', className)}
        style={
          {
            width: size,
            offsetPath: `rect(0 auto auto 0 round ${size}px)`,
            '--beam-from': colorFrom,
            '--beam-to': colorTo,
            ...style,
          } as MotionStyle
        }
        initial={{ offsetDistance: '0%' }}
        animate={{ offsetDistance: ['0%', '100%'] }}
        transition={{ repeat: Infinity, ease: 'linear', duration, delay: -delay, ...transition }}
      />
    </div>
  );
}
