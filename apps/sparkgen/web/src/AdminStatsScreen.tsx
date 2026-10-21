import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { adminCsvUrl, errorMessage, getAdminStats, type AdminAverages, type Average, type DayCount, type PlannedScenes } from './api.ts';

type Props = { onBack: () => void };

const aiu = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
const aiuFmt = (n: number | null) => (n === null ? '–' : `${aiu(n)} AIU`);
const countFmt = (n: number | null) => (n === null ? '–' : Math.round(n).toLocaleString('fr-FR'));
const css = (i: number) => ({ '--i': i }) as CSSProperties;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// Couleurs des cartes d'étape et des segments du donut.
const PALETTE = ['#60a5fa', '#34d399', '#f472b6', '#fbbf24'];

// « 42 s » ou « 1 min 12 s » ; « – » sans mesure.
function formatDuration(ms: number | null): string {
  if (ms === null) return '–';
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes === 0 ? `${seconds} s` : `${minutes} min ${seconds} s`;
}

// Compteur qui s'anime jusqu'à la valeur finale ; instantané si l'utilisateur réduit les animations.
function useCountUp(target: number | null, duration = 900) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (target === null) return;
    if (reduced()) {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = clamp01((now - start) / duration);
      setValue(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

function Count({ to, format }: { to: number | null; format: (n: number) => string }) {
  const value = useCountUp(to);
  return <>{to === null ? '–' : format(value)}</>;
}

// Anneau de progression ; pct null = pas de donnée.
function Ring({ pct, color }: { pct: number | null; color: string }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const p = pct === null ? 0 : clamp01(pct);
  return (
    <svg className="dash-ring" viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r={r} className="dash-ring-track" />
      <circle
        cx="28"
        cy="28"
        r={r}
        className="dash-ring-fill"
        style={{ stroke: color, strokeDasharray: `${c * p} ${c}` }}
        transform="rotate(-90 28 28)"
      />
    </svg>
  );
}

function Kpi({
  i,
  label,
  sub,
  ring,
  children,
}: {
  i: number;
  label: string;
  sub: ReactNode;
  ring?: { pct: number | null; color: string };
  children: ReactNode;
}) {
  return (
    <article className="dash-card dash-kpi" style={css(i)}>
      <div className="dash-kpi-body">
        <span className="muted small">{label}</span>
        <strong className="dash-kpi-value">{children}</strong>
        <span className="muted small">{sub}</span>
      </div>
      {ring && <Ring pct={ring.pct} color={ring.color} />}
    </article>
  );
}

// Carte d'une étape : coût moyen en premier, puis temps moyen, puis volume ; médiane et p90 en infobulle sur le temps.
function StepCard({
  i,
  title,
  unit,
  average,
  color,
}: {
  i: number;
  title: string;
  unit: string;
  average: Average;
  color: string;
}) {
  // Tout chronométré : le total suffit ; sinon on affiche les deux pour ne pas masquer les anciennes générations.
  const allTimed = average.samples > 0 && average.timed === average.samples;
  const percentiles = `Médiane ${formatDuration(average.msMedian)} · p90 ${formatDuration(average.msP90)}`;
  return (
    <article className="dash-card dash-step" style={{ ...css(i), '--c': color } as CSSProperties}>
      <div className="dash-step-head">
        <span className="dash-dot" />
        <h3>{title}</h3>
      </div>
      <div className="dash-step-figs">
        <div className="dash-step-cost">
          <span className="muted small">Coût moyen</span>
          <strong>{aiuFmt(average.aiu)}</strong>
        </div>
        <div className="dash-step-time" title={percentiles}>
          <span className="muted small">Temps moyen</span>
          <strong>{formatDuration(average.ms)}</strong>
        </div>
      </div>
      <p className="muted small">
        {average.samples} {unit}
        {average.timed > 0 && !allTimed && ` · ${average.timed} chronométrée(s)`}
      </p>
    </article>
  );
}


// Storyboards lancés par jour sur 30 jours (UTC) ; la partie réussie est en surbrillance.
function DailyBars({ daily }: { daily: DayCount[] }) {
  const byDay = new Map(daily.map((d) => [d.day, d] as const));
  const today = new Date();
  const days = Array.from({ length: 30 }, (_, k) => {
    const key = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (29 - k)))
      .toISOString()
      .slice(0, 10);
    return byDay.get(key) ?? { day: key, n: 0, done: 0 };
  });
  if (days.every((d) => d.n === 0)) {
    return <p className="muted small">Aucune génération de storyboard sur les 30 derniers jours.</p>;
  }
  const max = Math.max(...days.map((d) => d.n), 1);
  return (
    <>
      <div className="dash-bars" role="img" aria-label="Storyboards lancés et réussis par jour sur 30 jours">
        {days.map((d, k) => (
          <div key={d.day} className="dash-bar" style={css(k)} title={`${d.day} : ${d.n} lancé(s), ${d.done} réussi(s)`}>
            <div className="dash-bar-track" style={{ height: `${(d.n / max) * 100}%` }}>
              <div className="dash-bar-done" style={{ height: `${d.n ? (d.done / d.n) * 100 : 0}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="dash-axis muted small">
        <span>{days[0].day}</span>
        <span>{days[days.length - 1].day}</span>
      </div>
    </>
  );
}

// Répartition du temps moyen d'un storyboard réussi : script (plan) contre maquettes (scènes).
function StepDonut({ plan, scenes }: { plan: number | null; scenes: number | null }) {
  const parts = [
    { label: 'Script (plan)', value: plan ?? 0, color: PALETTE[0] },
    { label: 'Maquettes (scènes)', value: scenes ?? 0, color: PALETTE[1] },
  ];
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  if (total <= 0) return <p className="muted small">Pas encore de storyboard réussi et chronométré.</p>;

  const r = 40;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="dash-donut-wrap">
      <svg viewBox="0 0 120 120" className="dash-donut" role="img" aria-label="Répartition du temps moyen d'un storyboard">
        <circle cx="60" cy="60" r={r} className="dash-donut-track" />
        {parts.map((p) => {
          const len = (p.value / total) * c;
          const segment = (
            <circle
              key={p.label}
              cx="60"
              cy="60"
              r={r}
              fill="none"
              strokeWidth={16}
              stroke={p.color}
              strokeDasharray={`${len} ${c}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 60 60)"
            />
          );
          offset += len;
          return segment;
        })}
      </svg>
      <ul className="dash-legend">
        {parts.map((p) => (
          <li key={p.label}>
            <span className="dash-dot" style={{ background: p.color }} />
            {p.label} <strong>{Math.round((p.value / total) * 100)} %</strong> · {formatDuration(p.value)}
          </li>
        ))}
      </ul>
    </div>
  );
}

// Coût moyen par numéro de scène (Σ AIU / Σ appels) : une ligne par scène, barre relative au maximum.
function SceneRows({ scenes }: { scenes: AdminAverages['scenes'] }) {
  if (scenes.length === 0) return <p className="muted small">Aucune prévisualisation de scène sur les 30 derniers jours.</p>;
  const max = Math.max(...scenes.map((s) => s.aiu), 0.01);
  return (
    <ul className="dash-rows">
      {scenes.map((s, k) => (
        <li key={s.scene} style={css(k)}>
          <span>Scène {s.scene}</span>
          <div className="dash-meter" aria-hidden="true">
            <span style={{ width: `${(s.aiu / max) * 100}%` }} />
          </div>
          <strong>{aiuFmt(s.aiu)}</strong>
          <span className="muted small">{s.samples} ex.</span>
        </li>
      ))}
    </ul>
  );
}


// Générations par nombre de scènes prévu : une colonne par valeur de 1 au maximum observé (les valeurs absentes restent à 0).
function PlannedSceneChart({ planned }: { planned: PlannedScenes[] }) {
  const total = planned.reduce((sum, p) => sum + p.count, 0);
  if (total === 0) return <p className="muted small">Aucun plan de storyboard sur les 30 derniers jours.</p>;
  const byScenes = new Map(planned.map((p) => [p.scenes, p.count] as const));
  const top = Math.max(...planned.map((p) => p.scenes));
  const rows = Array.from({ length: top }, (_, k) => ({ scenes: k + 1, count: byScenes.get(k + 1) ?? 0 }));
  const max = Math.max(...rows.map((r) => r.count), 1);
  const peak = rows.reduce((best, r) => (r.count > best.count ? r : best));
  const mean = planned.reduce((sum, p) => sum + p.scenes * p.count, 0) / total;
  return (
    <>
      <p className="muted small">
        Moyenne de {mean.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} scène(s) sur {total} storyboard(s).
        Le plus fréquent : {peak.scenes} scène(s).
      </p>
      <div className="dash-scene-chart" role="img" aria-label="Nombre de générations par nombre de scènes prévu">
        {rows.map((r, k) => (
          <div
            key={r.scenes}
            className={`dash-scene-col${r.scenes === peak.scenes ? ' is-peak' : ''}`}
            style={css(k)}
            title={`${r.scenes} scène(s) : ${r.count} génération(s) (${Math.round((r.count / total) * 100)} %)`}
          >
            <strong>{r.count}</strong>
            <div className="dash-scene-bar" style={{ height: `${(r.count / max) * 128}px` }} />
          </div>
        ))}
      </div>
      <div className="dash-scene-labels muted small" aria-hidden="true">
        {rows.map((r) => (
          <span key={r.scenes}>{r.scenes}</span>
        ))}
      </div>
    </>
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
    <section className="panel dash">
      <div className="actions">
        <h2>Statistiques de consommation</h2>
        <span className="spacer" />
        <a className="dash-link" href={adminCsvUrl} download>
          Exporter CSV
        </a>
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

      {averages && <Dashboard averages={averages} />}
    </section>
  );
}

function Dashboard({ averages }: { averages: AdminAverages }) {
  const { creation, improve, storyboard, maquette, storyboardRuns: runs, breakdown } = averages;

  return (
    <div className="dash-body">
      <div className="dash-kpis">
        <Kpi
          i={0}
          label="Storyboards lancés"
          sub={`${runs.done} réussi(s) sur ${runs.total}`}
          ring={{ pct: runs.total > 0 ? runs.done / runs.total : null, color: PALETTE[1] }}
        >
          <Count to={runs.total} format={countFmt} />
        </Kpi>
        <Kpi
          i={1}
          label="Temps moyen d'un storyboard"
          sub={`Médiane ${formatDuration(storyboard.msMedian)} · p90 ${formatDuration(storyboard.msP90)}`}
        >
          <Count to={storyboard.ms} format={(n) => formatDuration(n)} />
        </Kpi>
        <Kpi
          i={2}
          label="Coût moyen d'un storyboard"
          sub={
            storyboard.min !== null && storyboard.max !== null
              ? `min ${aiu(storyboard.min)} · max ${aiu(storyboard.max)} AIU`
              : 'Aucune mesure'
          }
        >
          <Count to={storyboard.aiu} format={(n) => `${aiu(n)} AIU`} />
        </Kpi>
        <Kpi i={3} label="Coût moyen d'une maquette" sub={`par scène · ${maquette.samples} scène(s)`}>
          <Count to={maquette.aiu} format={(n) => `${aiu(n)} AIU`} />
        </Kpi>
      </div>

      <article className="dash-card">
        <h3>Générations par nombre de scènes</h3>
        <p className="muted small">Nombre de générations de storyboard pour chaque nombre de scènes prévu au plan.</p>
        <PlannedSceneChart planned={averages.plannedScenes} />
      </article>

      <h3>Coût et temps par étape</h3>
      <div className="dash-steps">
        <StepCard i={0} title="Génération de script" unit="génération(s)" average={creation} color={PALETTE[0]} />
        <StepCard i={1} title="Amélioration de script" unit="génération(s)" average={improve} color={PALETTE[1]} />
        <StepCard i={2} title="Création du storyboard" unit="génération(s)" average={storyboard} color={PALETTE[2]} />
        <StepCard i={3} title="Création de maquette" unit="scène(s)" average={maquette} color={PALETTE[3]} />
      </div>

      <div className="dash-grid">
        <article className="dash-card">
          <h3>Activité sur 30 jours</h3>
          <p className="muted small">Storyboards lancés par jour, en surbrillance ceux réussis.</p>
          <DailyBars daily={averages.daily} />
        </article>
        <article className="dash-card">
          <h3>Répartition du temps</h3>
          <p className="muted small">Moyenne d'un storyboard réussi : script et maquettes.</p>
          <StepDonut plan={breakdown.plan} scenes={breakdown.scenes} />
        </article>
      </div>

      <article className="dash-card">
        <h3>Coût moyen par numéro de scène</h3>
        <p className="muted small">Coût moyen d'une prévisualisation de maquette, scène par scène.</p>
        <SceneRows scenes={averages.scenes} />
      </article>
    </div>
  );
}

