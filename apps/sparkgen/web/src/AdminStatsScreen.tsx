import { useEffect, useState } from 'react';
import { errorMessage, getAdminStats, type AdminAverages, type Average } from './api.ts';

type Props = { onBack: () => void };

const aiu = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

// « 42 s » ou « 1 min 12 s » ; « – » sans mesure.
function formatDuration(ms: number | null): string {
  if (ms === null) return '–';
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes === 0 ? `${seconds} s` : `${minutes} min ${seconds} s`;
}

// Courbe des dernières générations ; les valeurs absentes (null) sont sautées.
function Sparkline({ values, label }: { values: (number | null)[]; label: string }) {
  const points = values.flatMap((v, i) => (v === null ? [] : [{ i, v }]));
  if (points.length < 2) return <div className="sparkline-empty" aria-hidden="true" />;

  const width = 160;
  const height = 48;
  const min = Math.min(...points.map((p) => p.v));
  const max = Math.max(...points.map((p) => p.v));
  const span = max - min || 1;
  const x = (i: number) => (i / Math.max(values.length - 1, 1)) * width;
  const y = (v: number) => height - 4 - ((v - min) / span) * (height - 8);
  const line = points.map((p) => `${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];

  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <polyline points={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last.i)} cy={y(last.v)} r={3} className="sparkline-dot" />
    </svg>
  );
}

// Carte d'un type de génération : coût moyen et temps moyen, chacun avec sa courbe.
function MetricCard({ title, unit, average }: { title: string; unit: string; average: Average }) {
  const hasSamples = average.samples > 0;
  return (
    <article className="metric-card">
      <h3>{title}</h3>
      <div className="metric-row">
        <div>
          <span className="muted small">Coût moyen</span>
          <strong>{average.aiu === null ? '–' : `${aiu(average.aiu)} AIU`}</strong>
        </div>
        <Sparkline values={average.series.map((p) => p.aiu)} label={`Coût de ${title.toLowerCase()} par ${unit}`} />
      </div>
      <div className="metric-row">
        <div>
          <span className="muted small">Temps moyen</span>
          <strong>{formatDuration(average.ms)}</strong>
        </div>
        <Sparkline values={average.series.map((p) => p.ms)} label={`Temps de ${title.toLowerCase()} par ${unit}`} />
      </div>
      <p className="muted small metric-footer">
        {average.samples} {unit}
        {hasSamples && ` · ${average.timed} chronométré(s)`}
        {hasSamples && average.min !== null && average.max !== null && (
          <>
            {' '}· min {aiu(average.min)} · max {aiu(average.max)} AIU
          </>
        )}
      </p>
    </article>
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
        Moyennes sur tous les comptes, sur les 30 derniers jours. Coût en AIU. « Génération de script » désigne l’étape
        plan ; le storyboard compte les jobs terminés (plan et maquettes) ; la maquette est mesurée par scène. Les durées
        ne sont mesurées que pour les nouvelles générations : les anciennes affichent « – ».
      </p>

      {error && <p className="alert" role="alert">{error}</p>}
      {!averages && !error && <p className="muted">Chargement…</p>}

      {averages && (
        <>
          <div className="metric-grid">
            <MetricCard title="Génération de script" unit="génération(s)" average={averages.creation} />
            <MetricCard title="Amélioration de script" unit="génération(s)" average={averages.improve} />
            <MetricCard title="Création du storyboard" unit="génération(s)" average={averages.storyboard} />
            <MetricCard title="Création de maquette" unit="scène(s)" average={averages.maquette} />
          </div>

          <h3>Coût moyen par numéro de scène</h3>
          <p className="muted small">Une barre par numéro de scène, avec le nombre de prévisualisations mesurées.</p>
          <SceneChart scenes={averages.scenes} />
        </>
      )}
    </section>
  );
}
