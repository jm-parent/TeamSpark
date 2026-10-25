import type { ComponentProps } from 'react';
import { cn } from './cn';

export default function Card({ className, ...props }: ComponentProps<'section'>) {
  return <section className={cn('flex flex-col gap-3 rounded-2xl border border-line bg-panel p-4', className)} {...props} />;
}
