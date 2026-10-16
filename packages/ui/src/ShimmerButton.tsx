import type { ComponentProps } from 'react';
import { cn } from './cn';

// Magic UI : bouton à reflet animé. Le fond et le reflet suivent le thème (--accent, --on-accent).
export default function ShimmerButton({
  className,
  children,
  shimmerDuration = '3s',
  ...props
}: ComponentProps<'a'> & { shimmerDuration?: string }) {
  return (
    <a
      style={{ '--speed': shimmerDuration } as React.CSSProperties}
      className={cn(
        'group relative z-0 inline-flex cursor-pointer items-center justify-center gap-2 overflow-hidden whitespace-nowrap rounded-xl border border-line px-6 py-3 font-semibold text-on-accent [container-type:size] bg-accent no-underline transition-transform duration-300 ease-in-out active:translate-y-px hover:bg-accent-hi',
        className,
      )}
      {...props}
    >
      <div className="absolute inset-0 -z-30 overflow-visible blur-[2px] [container-type:size]">
        <div className="absolute inset-0 h-[100cqh] animate-shimmer-slide [aspect-ratio:1] [border-radius:0] [mask:none]">
          <div className="absolute -inset-full w-auto rotate-0 animate-spin-around [background:conic-gradient(from_calc(270deg-(var(--spread)*0.5)),transparent_0,white_var(--spread),transparent_var(--spread))] [translate:0_0] [--spread:90deg]" />
        </div>
      </div>
      {children}
      <div className="absolute inset-0 -z-20 rounded-[inherit] bg-accent" />
    </a>
  );
}
