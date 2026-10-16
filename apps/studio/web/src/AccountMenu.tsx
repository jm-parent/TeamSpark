import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import ThemePicker from './Theme';
import { ACHIEVEMENTS, unlock, useAchievements } from './achievementsStore';
import { dropSeeds } from './seedsStore';
import { getSparkySnap, sparkyReact } from './sparkyStore';

const SEED_TAPS = 5;
const SEED_TAPS_MS = 2000;
const TEAMSPARK_URL = 'https://gentle-dune-0c9b64b03.2.azurestaticapps.net/';

export type Account = { login: string; name?: string; admin?: boolean; foundry?: boolean; engine?: 'copilot' | 'foundry' };

type Quota = {
  source: 'copilot' | 'foundry';
  unknown?: boolean;
  unlimited?: boolean;
  percentUsed?: number;
  used?: number;
  entitlement?: number;
  unit?: string;
  resetDate?: string | null;
};
type QuotaState = { status: 'loading' | 'ok' | 'error'; quota?: Quota };

const QUOTA_REFRESH_MS = 60_000;

// Charge le quota à l'ouverture du menu ; une valeur de moins d'une minute n'est pas rechargée.
function useQuota(open: boolean) {
  const [state, setState] = useState<QuotaState>({ status: 'loading' });
  const loadedAt = useRef(0);
  useEffect(() => {
    if (!open || (state.status === 'ok' && Date.now() - loadedAt.current < QUOTA_REFRESH_MS)) return;
    let live = true;
    setState((s) => ({ ...s, status: 'loading' }));
    fetch('/api/quota')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((quota: Quota) => {
        if (!live) return;
        loadedAt.current = Date.now();
        setState({ status: 'ok', quota });
        if (!quota.unlimited && !quota.unknown && (quota.percentUsed ?? 0) >= 90) sparkyReact('warning'); // quota presque épuisé
      })
      .catch(() => live && setState((s) => ({ ...s, status: 'error' })));
    return () => void (live = false);
  }, [open]);
  const retry = () => (loadedAt.current = 0, setState((s) => ({ ...s, status: 'loading' })));
  return { ...state, retry };
}

const initials = (label: string) => {
  const parts = label.split(/[\s_.-]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : label.slice(0, 2)).toUpperCase();
};
const number = new Intl.NumberFormat('fr-FR');
const day = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="account-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

function QuotaGauge({ engine, retry, status, quota }: { engine: Account['engine'] } & ReturnType<typeof useQuota>) {
  const taps = useRef<number[]>([]);
  if (engine === 'foundry' || quota?.source === 'foundry')
    return <p className="account-quota-note">Quota géré par l’équipe (modèle Foundry) : rien à surveiller ici.</p>;
  if (!quota) {
    return status === 'error' ? (
      <p className="account-quota-note">
        Quota indisponible. <button type="button" className="link" onClick={retry}>Réessayer</button>
      </p>
    ) : (
      <p className="account-quota-note">Chargement du quota…</p>
    );
  }
  if (quota.unknown) return <p className="account-quota-note">Quota Copilot non communiqué pour ce compte.</p>;

  const pct = quota.percentUsed ?? 0;
  const level = quota.unlimited || pct < 65 ? 'ok' : pct < 85 ? 'low' : 'critical';
  const unit = quota.unit ?? 'requêtes';
  // Œuf de Pâques : 5 clics en moins de 2 s sur la jauge font tomber des graines pour Sparky.
  const tap = (e: MouseEvent<HTMLDivElement>) => {
    if (quota.unlimited || !getSparkySnap().prefs.visible) return;
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < SEED_TAPS_MS), now];
    if (taps.current.length < SEED_TAPS) return;
    taps.current = [];
    unlock('gauge');
    const r = e.currentTarget.querySelector('.account-gauge')?.getBoundingClientRect();
    if (r) dropSeeds(pct, { x: e.clientX, y: r.bottom });
  };
  return (
    <div className={`account-quota ${level}`} onClick={tap}>
      <div className="account-quota-head">
        <span>Quota Copilot consommé</span>
        <b>{quota.unlimited ? 'Illimité' : `${number.format(pct)} %`}</b>
      </div>
      <div className="account-gauge" role="progressbar" aria-label="Quota Copilot consommé" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <i style={{ width: `${pct}%` }} />
      </div>
      {!quota.unlimited && (
        <small>
          {number.format(quota.used ?? 0)} / {number.format(quota.entitlement ?? 0)} {unit} utilisés
          {quota.resetDate && !Number.isNaN(Date.parse(quota.resetDate)) ? ` · remise à zéro le ${day.format(new Date(quota.resetDate))}` : ''}
        </small>
      )}
      {status === 'error' && <small>Valeur possiblement périmée. <button type="button" className="link" onClick={retry}>Actualiser</button></small>}
    </div>
  );
}

export default function AccountMenu({ account, onLogout, onSparky, onAchievements, onFeedback, onEngine }: { account: Account; onLogout: () => void; onSparky: () => void; onAchievements: () => void; onFeedback: () => void; onEngine: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const quota = useQuota(open);
  const unlockedCount = Object.keys(useAchievements().unlocked).length;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => root.current?.contains(e.target as Node) || setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (setOpen(false), trigger.current?.focus());
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc));
  }, [open]);

  const name = account.name || account.login;
  const engine = account.engine ?? 'copilot';
  const engineLabel = engine === 'foundry' ? 'Foundry (équipe)' : 'GitHub Copilot';
  const role = account.admin ? 'Admin' : 'Utilisateur';
  const run = (fn: () => void) => () => (setOpen(false), fn());

  return (
    <div className="account" ref={root}>
      <button ref={trigger} type="button" className="account-btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="account-avatar" aria-hidden="true">
          {initials(name)}
          <i className="account-dot" />
        </span>
        <span className="account-id">
          <b>{name}</b>
          <small>{role}</small>
        </span>
        <svg className="account-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="account-panel" role="dialog" aria-label="Mon compte">
          <section className="account-card">
            <div className="account-who">
              <span className="account-avatar big" aria-hidden="true">{initials(name)}</span>
              <div>
                <b>{name}</b>
                <code>{account.login}</code>
              </div>
              <span className={`account-role${account.admin ? ' admin' : ''}`}>{role}</span>
            </div>
            <div className="account-meta">
              <span>Moteur IA : <b>{engineLabel}</b></span>
              <span className="account-ok">Connecté</span>
            </div>
          </section>

          <QuotaGauge engine={engine} {...quota} />

          <nav className="account-items" aria-label="Paramètres">
            <div className="account-row">
              <span>
                <Icon><circle cx="12" cy="12" r="9" /><path d="M12 3v18M12 3a9 9 0 0 1 0 18" /></Icon>
                Thème d’affichage
              </span>
              <ThemePicker />
            </div>
            <button type="button" onClick={run(onSparky)}>
              <Icon><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></Icon>
              Personnaliser Sparky
            </button>
            <button type="button" onClick={run(onAchievements)}>
              <Icon><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 20h8M10 17h4" /></Icon>
              Succès
              <small>{unlockedCount}/{ACHIEVEMENTS.length}</small>
            </button>
            <a href="#/history" onClick={() => setOpen(false)}>
              <Icon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icon>
              Historique des sessions
            </a>
            <a href="/gen/" onClick={() => setOpen(false)}>
              <Icon><rect x="3" y="6" width="5" height="4" rx="1" /><rect x="9.5" y="6" width="5" height="4" rx="1" /><rect x="16" y="6" width="5" height="4" rx="1" /><path d="M5.5 14v3M12 14v3M18.5 14v3M4 19h16" /></Icon>
              Gen
              <small>Storyboard et vidéo</small>
            </a>
            <a href={TEAMSPARK_URL} target="_blank" rel="noopener noreferrer" onClick={() => (setOpen(false), unlock('glasses-star'))}>
              <Icon><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></Icon>
              TeamSpark ↗
              <small>Vitrine de l’équipe</small>
            </a>
            <button type="button" onClick={run(onFeedback)}>
              <Icon><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /><path d="M12 8v4M12 16h.01" /></Icon>
              Signaler un problème
            </button>
            {account.foundry && (
              <button type="button" onClick={run(onEngine)}>
                <Icon><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 9h6v6H9z" /></Icon>
                Moteur d’IA
                <small>{engineLabel}</small>
              </button>
            )}
            {account.admin && (
              <a href="#/admin" onClick={() => setOpen(false)}>
                <Icon><path d="M12 3 4 6v6c0 4.5 3.2 8 8 9 4.8-1 8-4.5 8-9V6z" /><path d="m9 12 2 2 4-4" /></Icon>
                Administration &amp; Équipe
              </a>
            )}
            {account.admin && (
              <a href="#/admin/stats" onClick={() => setOpen(false)}>
                <Icon><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></Icon>
                Statistiques de génération
              </a>
            )}
            {account.admin && (
              <a href="#/admin/feedback" onClick={() => setOpen(false)}>
                <Icon><path d="M4 5h16v11H8l-4 4z" /></Icon>
                Signalements
              </a>
            )}
          </nav>

          <button type="button" className="account-out" onClick={run(onLogout)}>
            <Icon><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></Icon>
            Se déconnecter
          </button>
        </div>
      )}
    </div>
  );
}
