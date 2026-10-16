import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Passe à vrai une image après le montage, et à chaque changement de `dep` : déclenche les transitions CSS d'entrée.
export function useReveal(dep: unknown) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(false);
    let b = 0;
    const a = requestAnimationFrame(() => (b = requestAnimationFrame(() => setOn(true))));
    return () => (cancelAnimationFrame(a), cancelAnimationFrame(b));
  }, [dep]);
  return on;
}

// Valeur qui monte de l'ancienne à la nouvelle (ease-out) ; immédiate si l'utilisateur réduit les animations.
export function useCountUp(target: number | null | undefined, ms = 1000) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (target == null) return;
    if (reduced()) return setV(target);
    const start = from.current;
    let t0 = -1;
    let raf = 0;
    const tick = (now: number) => {
      if (t0 < 0) t0 = now;
      const p = Math.min(1, (now - t0) / ms);
      const val = start + (target - start) * (1 - Math.pow(1 - p, 3));
      from.current = val;
      setV(val);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return target == null ? null : v;
}

export function Count({ value, fmt }: { value: number | null | undefined; fmt: (n: number | null) => string }) {
  return <>{fmt(useCountUp(value))}</>;
}

const css = (i: number) => ({ '--i': i }) as CSSProperties;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function Card({ title, hint, i = 0, children }: { title: string; hint?: ReactNode; i?: number; children: ReactNode }) {
  return (
    <section className="dash-card" style={css(i)}>
      <header>
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
      </header>
      {children}
    </section>
  );
}

export function Kpi({ label, value, fmt, sub, i, ring }: { label: string; value: number | null | undefined; fmt: (n: number | null) => string; sub?: ReactNode; i: number; ring?: { value: number | null; on: boolean } }) {
  return (
    <div className="dash-kpi" style={css(i)}>
      <div>
        <span className="dash-kpi-label">{label}</span>
        <b><Count value={value} fmt={fmt} /></b>
        {sub && <small>{sub}</small>}
      </div>
      {ring && <Ring value={ring.value} on={ring.on} />}
    </div>
  );
}

export function Ring({ value, on }: { value: number | null; on: boolean }) {
  const pct = clamp01(value ?? 0) * 100;
  return (
    <svg className="dash-ring" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="15.9155" className="track" />
      <circle cx="18" cy="18" r="15.9155" className="fill" strokeDasharray={`${on ? pct : 0} 100`} transform="rotate(-90 18 18)" />
    </svg>
  );
}

export type TierStat = { id: string; name: string; level: number; n: number; done: number; eurPer20s: number | null; tokensPer20s: number | null; inputPer20s: number | null; outputPer20s: number | null; render20s: number | null; compose20s: number | null; steps: { id: string; ms: number | null }[] };

// Un modèle de coût : montant moyen par 20 s de vidéo, barre proportionnelle au plus cher.
export function TierCard({ tier, max, on, fmt, i }: { tier: TierStat; max: number; on: boolean; fmt: (n: number | null) => string; i: number }) {
  const has = tier.eurPer20s != null;
  return (
    <div className={`dash-tier t${tier.level}${has ? '' : ' empty'}`} style={css(i)}>
      <div className="dash-tier-head">
        <span className="dash-tier-price" aria-hidden="true">{'$'.repeat(tier.level)}</span>
        <b>{tier.name}</b>
      </div>
      <div className="dash-tier-value">{has ? <Count value={tier.eurPer20s} fmt={fmt} /> : '–'}</div>
      <small>par 20 s de vidéo</small>
      <div className="dash-meter"><i style={{ width: on && has ? `${clamp01(tier.eurPer20s! / (max || 1)) * 100}%` : 0 }} /></div>
      <small>{has ? `${tier.done} génération${tier.done > 1 ? 's' : ''} réussie${tier.done > 1 ? 's' : ''}` : 'Pas encore de données'}</small>
    </div>
  );
}

// Tokens moyens par 20 s : entrée + sortie empilées, repère de l'hypothèse d'estimation.
export function TokenBars({ tiers, hypothesis, on, fmt }: { tiers: TierStat[]; hypothesis: number; on: boolean; fmt: (n: number | null) => string }) {
  const max = Math.max(hypothesis * 1.1, ...tiers.map((t) => t.tokensPer20s ?? 0));
  const pos = (v: number) => `${clamp01(v / max) * 100}%`;
  return (
    <div className="dash-tokens">
      {tiers.map((t, i) => {
        const has = t.tokensPer20s != null;
        return (
          <div key={t.id} className={`dash-token-row t${t.level}`} style={css(i)}>
            <span className="dash-token-name">{t.name}</span>
            <div className="dash-token-track">
              {has && (
                <>
                  <i className="in" style={{ width: on ? pos(t.inputPer20s ?? 0) : 0 }} />
                  <i className="out" style={{ width: on ? pos(t.outputPer20s ?? 0) : 0, left: on ? pos(t.inputPer20s ?? 0) : 0 }} />
                </>
              )}
              <span className="dash-token-mark" style={{ left: pos(hypothesis) }} title={`Hypothèse d'estimation : ${fmt(hypothesis)} tokens / 20 s`} />
            </div>
            <span className="dash-token-val">
              {has ? (
                <>
                  <b><Count value={t.tokensPer20s} fmt={fmt} /></b>
                  <small>entrée {fmt(t.inputPer20s)} · sortie {fmt(t.outputPer20s)}</small>
                </>
              ) : (
                '–'
              )}
            </span>
          </div>
        );
      })}
      <p className="dash-legend">
        <span><i className="in" /> Entrée</span>
        <span><i className="out" /> Sortie</span>
        <span><i className="mark" /> Hypothèse actuelle ({fmt(hypothesis)})</span>
      </p>
    </div>
  );
}

// Temps de rendu ramené à 20 s de vidéo, par modèle de coût ; la composition sert de repère.
export function RenderTierBars({ tiers, on, fmtMs }: { tiers: TierStat[]; on: boolean; fmtMs: (ms: number | null) => string }) {
  const max = Math.max(0, ...tiers.map((t) => t.render20s ?? 0));
  return (
    <div className="dash-tokens">
      {tiers.map((t, i) => (
        <div key={t.id} className={`dash-token-row t${t.level}`} style={css(i)}>
          <span className="dash-token-name">{t.name}</span>
          <div className="dash-token-track dash-step-track">
            {t.render20s != null && (
              <i style={{ width: on ? `${(t.render20s / max) * 100}%` : 0, background: PALETTE[0] }} title={`Rendu : ${fmtMs(t.render20s)} pour 20 s de vidéo`} />
            )}
          </div>
          <span className="dash-token-val">
            {t.render20s != null ? (
              <>
                <b>{fmtMs(t.render20s)}</b>
                <small>composition {fmtMs(t.compose20s)} · {t.done} génération{t.done > 1 ? 's' : ''}</small>
              </>
            ) : (
              '–'
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

export type Day = { day: string; n: number; done: number; eur: number };

// Activité quotidienne : générations lancées (barre claire) et réussies (barre pleine), jours sans activité compris.
export function DailyBars({ daily, days, on }: { daily: Day[]; days: number; on: boolean }) {
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const series = Array.from({ length: days }, (_, k) => {
    const day = new Date(Date.now() - (days - 1 - k) * 86_400_000).toISOString().slice(0, 10);
    return byDay.get(day) ?? { day, n: 0, done: 0, eur: 0 };
  });
  const max = Math.max(1, ...series.map((d) => d.n));
  const W = 1000;
  const H = 180;
  const slot = W / days;
  const bw = Math.max(1.5, slot * 0.68);
  const h = (v: number) => (v / max) * (H - 8);
  return (
    <div className={`dash-daily${on ? ' on' : ''}`}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Générations par jour">
        {[0.25, 0.5, 0.75].map((g) => <line key={g} x1="0" x2={W} y1={H - g * (H - 8)} y2={H - g * (H - 8)} className="grid" />)}
        {series.map((d, k) => (
          <g key={d.day} style={css(Math.min(k, 40))}>
            <rect className="all" x={k * slot + (slot - bw) / 2} y={H - h(d.n)} width={bw} height={Math.max(h(d.n), 0)} rx={Math.min(3, bw / 2)}>
              <title>{`${d.day} : ${d.n} lancée${d.n > 1 ? 's' : ''}, ${d.done} réussie${d.done > 1 ? 's' : ''}`}</title>
            </rect>
            {d.done > 0 && <rect className="ok" x={k * slot + (slot - bw) / 2} y={H - h(d.done)} width={bw} height={h(d.done)} rx={Math.min(3, bw / 2)} />}
          </g>
        ))}
      </svg>
      <div className="dash-daily-axis">
        <span>{series[0]?.day}</span>
        <span>max {max} / jour</span>
        <span>{series.at(-1)?.day}</span>
      </div>
      <p className="dash-legend">
        <span><i className="ok" /> Réussies</span>
        <span><i className="all" /> Lancées</span>
      </p>
    </div>
  );
}

const PALETTE = ['#60a5fa', '#34d399', '#f472b6', '#fbbf24', '#a78bfa', '#22d3ee'];

// Répartition du temps moyen par étape.
export function StepDonut({ steps, label, on, fmtMs }: { steps: { id: string; ms: number | null }[]; label: (id: string) => string; on: boolean; fmtMs: (ms: number | null) => string }) {
  const list = steps.filter((s) => (s.ms ?? 0) > 0);
  const total = list.reduce((a, s) => a + s.ms!, 0);
  let acc = 0;
  return (
    <div className="dash-donut">
      <svg viewBox="0 0 36 36" role="img" aria-label="Répartition du temps par étape">
        <circle cx="18" cy="18" r="15.9155" className="track" />
        {list.map((s, k) => {
          const pct = (s.ms! / total) * 100;
          const offset = 25 - acc;
          acc += pct;
          return (
            <circle key={s.id} cx="18" cy="18" r="15.9155" className="seg" stroke={PALETTE[k % PALETTE.length]} strokeDasharray={`${on ? Math.max(pct - 0.6, 0.1) : 0} 100`} strokeDashoffset={offset} style={{ transitionDelay: `${k * 120}ms` }} />
          );
        })}
      </svg>
      <div className="dash-donut-center"><b>{fmtMs(total || null)}</b><small>en moyenne</small></div>
      <ul>
        {list.map((s, k) => (
          <li key={s.id}>
            <i style={{ background: PALETTE[k % PALETTE.length] }} />
            <span>{label(s.id)}</span>
            <b>{fmtMs(s.ms)}</b>
            <small>{Math.round((s.ms! / total) * 100)} %</small>
          </li>
        ))}
      </ul>
    </div>
  );
}
