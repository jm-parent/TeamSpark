import { downloadUrl, sourceUrl, videoUrl } from './api';
import { BeforeAfter } from './BeforeAfter';

interface Props {
  jobId: string;
  styleName: string | null;
  onRestart: () => void;
}

export function ResultStep({ jobId, styleName, onRestart }: Props) {
  return (
    <section className="step">
      <h2>5. Résultat</h2>
      <p className="hint">
        {styleName ? `Style : ${styleName}.` : 'Sans style.'} Faites glisser le curseur pour comparer avant et après.
      </p>
      <BeforeAfter sourceSrc={sourceUrl(jobId)} videoSrc={videoUrl(jobId)} />
      <div className="actions">
        <a className="button primary" href={downloadUrl(jobId)} download>
          Télécharger la photo animée (MP4)
        </a>
        <button type="button" onClick={onRestart}>
          Nouvelle création
        </button>
      </div>
    </section>
  );
}
