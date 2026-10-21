import { useEffect, useState } from 'react';
import { errorMessage, getAdminStats, type AdminAverages, type Average } from './api.ts';

type Props = { onBack: () => void };

const aiu = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

// Moyenne d'AIU par génération ; « – » tant qu'aucun échantillon n'existe sur les 30 jours.
function Kpi({ label, average }: { label: string; average: Average }) {
  return (
    <div className="kpi">
      <span className="muted small">{label}</span>
      <strong>{average.aiu === null ? '–' : `${aiu(average.aiu)} AIU`}</strong>
      <span className="muted small">
        {average.samples} génération(s) sur 30 jours
      </span>
    </div>
  );
}

// Un barre par numéro de scène : coût moyen (Σ AIU / Σ appels) du mockup de cette scène.
function SceneChart({ scenes }: { scenes: AdminAverages['scenes'] }) {
  if (scenes.length === 0) return <p className="muted">Aucune prévisualisation de scène sur les 30 derniers jours.</p>;

  const width = 560;
  const height = 220;
  const pad = { top: 16, right: 12, bottom: 36, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const max = Math.max(...scenes.map((s) => s.aiu), 0.01);
  const slot = plotW / scenes.length;
  const barW = Math.min(48, slot * 0.6);

  return (
    <svg
      className="scene-chart"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Coût moyen en AIU par numéro de scène"
    >
      <line x1={pad.left} x2={width - pad.right} y1={pad.top + plotH} y2={pad.top + plotH} className="axis" />
      {scenes.map((s, i) => {
        const h = (s.aiu / max) * plotH;
        const x = pad.left + i * slot + (slot - barW) / 2;
        const y = pad.top + plotH - h;
        return (
          <g key={s.scene}>
            <rect x={x} y={y} width={barW} height={h} rx={3} className="bar" />
            <text x={x + barW / 2} y={y - 4} textAnchor="middle" className="bar-value">
              {aiu(s.aiu)}
            </text>
            <text x={x + barW / 2} y={pad.top + plotH + 16} textAnchor="middle" className="bar-label">
              Scène {s.scene}
            </text>
            <text x={x + barW / 2} y={pad.top + plotH + 30} textAnchor="middle" className="bar-samples">
              {s.samples} ex.
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function AdminStatsScreen({ onBack }: Props) {
  const [averages, setAverages] = useState<AdminAverages | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getAdminStats()
      .then((s) => setAverages(s.averages))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  return (
    <section className="panel usage">
      <div className="actions">
        <h2>Statistiques de consommation</h2>
        <span className="spacer" />
        <button type="button" className="secondary" onClick={onBack}>
          ← Retour au script
        </button>
      </div>
      <p className="muted small">
        Moyennes sur tous les comptes, sur les 30 derniers jours, en AIU. « Création de script » désigne l’étape plan du
        storyboard.
      </p>

      {error && <p className="alert" role="alert">{error}</p>}
      {!averages && !error && <p className="muted">Chargement…</p>}

      {averages && (
        <>
          <div className="kpis">
            <Kpi label="Amélioration de script (moyenne)" average={averages.improve} />
            <Kpi label="Création de script (moyenne)" average={averages.creation} />
          </div>

          <h3>Coût moyen par création de maquette</h3>
          <p className="muted small">Une barre par numéro de scène, avec le nombre de prévisualisations mesurées.</p>
          <SceneChart scenes={averages.scenes} />
        </>
      )}
    </section>
  );
}
