import type { Storyboard } from '../api.ts';
import { listPaths, type StoryPath } from '../timelineGraph.ts';

const END_LABEL: Record<Exclude<StoryPath['end'], 'fin'>, string> = {
  'non relié': 'Non relié',
  boucle: 'Boucle',
};

export function RecapPaths({ storyboard }: { storyboard: Storyboard }) {
  const paths = listPaths(storyboard);
  if (paths.length === 0) {
    return <p className="muted small">Ajoute une première scène pour voir les chemins.</p>;
  }
  return (
    <ol className="recap-paths">
      {paths.map((path, index) => (
        <li key={index} className={`recap-path${path.end === 'fin' ? '' : ' recap-path-warn'}`}>
          <span className="recap-path-num">{index + 1}</span>
          <ol className="recap-path-steps">
            {path.steps.map((step, i) => (
              <li key={`${step.id}-${i}`}>
                {step.choix && <span className="recap-path-choice">{step.choix}</span>}
                <span>{step.titre}</span>
              </li>
            ))}
          </ol>
          <span className={`recap-path-end${path.end === 'fin' ? ' recap-path-end-fin' : ''}`}>
            {path.end === 'fin'
              ? 'Fin'
              : path.end === 'non relié'
                ? `Choix « ${path.choixNonRelie} » non relié`
                : END_LABEL[path.end]}
          </span>
        </li>
      ))}
    </ol>
  );
}
