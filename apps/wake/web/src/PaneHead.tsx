import type { ReactNode } from 'react';
import SplitText from './bits/SplitText';

// En-tête commun aux étapes : le titre se compose mot à mot à chaque arrivée sur l'étape.
export function PaneHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <>
      <div className="pane-head">
        <SplitText
          tag="h2"
          text={title}
          splitType="words"
          delay={60}
          duration={0.7}
          effect="blur"
          trigger="load"
          textAlign="left"
        />
      </div>
      {children && <p className="pane-hint">{children}</p>}
    </>
  );
}
