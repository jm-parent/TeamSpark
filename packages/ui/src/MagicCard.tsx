import type { ComponentProps } from 'react';
import { cn } from './cn';

// Magic UI : carte dont le halo suit le curseur (couleur d'accent du thème).
export default function MagicCard({ className, children, ...props }: ComponentProps<'a'>) {
  return (
    <a
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
        e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
      }}
      className={cn(
        'group relative block overflow-hidden rounded-2xl border border-line bg-panel p-6 text-inherit no-underline shadow-[var(--shadow)] transition duration-200 hover:-translate-y-1 hover:border-accent-line focus-visible:outline-2 focus-visible:outline-accent-hi',
        className,
      )}
      {...props}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: 'radial-gradient(260px circle at var(--mx, 50%) var(--my, 50%), var(--accent-glow), transparent 70%)' }}
      />
      <div className="relative grid gap-3">{children}</div>
    </a>
  );
}
