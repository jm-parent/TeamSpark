import type { ReactNode } from 'react';

export function StepBox({ num, title, desc, badge, children }: { num: string; title: string; desc: string; badge?: string; children: ReactNode }) {
  const id = `box-${num.replace('.', '-')}`;
  return (
    <section className="panel box" aria-labelledby={id}>
      <header className="box-head">
        <span className="box-num" aria-hidden="true">{num}</span>
        <div>
          <h2 id={id}>{title}</h2>
          <p>{desc}</p>
        </div>
        {badge ? <span className="box-req">{badge}</span> : null}
      </header>
      {children}
    </section>
  );
}
