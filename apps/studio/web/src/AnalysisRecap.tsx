import { duration } from './format';

export type AnalysisSummary = {
  description: string;
  audience: string;
  sequences: { title: string; description: string }[];
};
export type Recap = AnalysisSummary & { durationMs?: number };

// Résumé de l'analyse affiché sous l'étape d'import (dépôt, dossier, document, visite).
export default function AnalysisRecap({ result }: { result: Recap }) {
  return (
    <div className="deck-recap">
      {result.description && <p><b>Ce que l’IA a compris :</b> {result.description}</p>}
      {result.audience && <p><b>Public :</b> {result.audience}</p>}
      {result.sequences.length > 0 && (
        <>
          <p><b>Proposition de vidéo</b> (modifiable à l’étape « Style &amp; durée ») :</p>
          <ol>
            {result.sequences.map((s, i) => (
              <li key={i}><b>{s.title}</b>{s.description && ` — ${s.description}`}</li>
            ))}
          </ol>
        </>
      )}
      {result.durationMs != null && <p><b>Temps d’analyse :</b> {duration(result.durationMs)}</p>}
    </div>
  );
}
