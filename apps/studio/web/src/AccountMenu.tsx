import { useEffect, useRef, useState, type MouseEvent } from 'react';
import SharedAccountMenu, { AccountIcon as Icon, type Account as BaseAccount } from '@sparks/ui/AccountMenu';
import { ACHIEVEMENTS, unlock, useAchievements } from './achievementsStore';
import { dropSeeds } from './seedsStore';
import { getSparkySnap, sparkyReact } from './sparkyStore';

const SEED_TAPS = 5;
const SEED_TAPS_MS = 2000;

export type Account = BaseAccount & { foundry?: boolean; engine?: 'copilot' | 'foundry' };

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

const number = new Intl.NumberFormat('fr-FR');
const day = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });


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

type Props = { account: Account; onLogout: () => void; onSparky: () => void; onAchievements: () => void; onFeedback: () => void; onEngine: () => void };

// Menu du compte commun (@sparks/ui), complété par les entrées propres à Studio : quota, Sparky, succès, historique, moteur, administration.
export default function AccountMenu({ account, onLogout, onSparky, onAchievements, onFeedback, onEngine }: Props) {
  const [open, setOpen] = useState(false);
  const quota = useQuota(open);
  const unlockedCount = Object.keys(useAchievements().unlocked).length;
  const engine = account.engine ?? 'copilot';
  const engineLabel = engine === 'foundry' ? 'Foundry (équipe)' : 'GitHub Copilot';

  return (
    <SharedAccountMenu
      account={account}
      onLogout={onLogout}
      onThemeChange={() => unlock('theme')}
      onOpenChange={setOpen}
      meta={<>Moteur IA : <b>{engineLabel}</b></>}
      before={<QuotaGauge engine={engine} {...quota} />}
      items={(close) => {
        const run = (fn: () => void) => () => (close(), fn());
        return (
          <>
            <button type="button" onClick={run(onSparky)}>
              <Icon><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></Icon>
              Personnaliser Sparky
            </button>
            <button type="button" onClick={run(onAchievements)}>
              <Icon><path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v1a4 4 0 0 0 4 4M16 6h4v1a4 4 0 0 1-4 4M12 13v4M8 20h8M10 17h4" /></Icon>
              Succès
              <small>{unlockedCount}/{ACHIEVEMENTS.length}</small>
            </button>
            <a href="#/history" onClick={close}>
              <Icon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icon>
              Historique des sessions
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
              <a href="#/admin" onClick={close}>
                <Icon><path d="M12 3 4 6v6c0 4.5 3.2 8 8 9 4.8-1 8-4.5 8-9V6z" /><path d="m9 12 2 2 4-4" /></Icon>
                Administration &amp; Équipe
              </a>
            )}
            {account.admin && (
              <a href="#/admin/stats" onClick={close}>
                <Icon><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></Icon>
                Statistiques de génération
              </a>
            )}
            {account.admin && (
              <a href="#/admin/feedback" onClick={close}>
                <Icon><path d="M4 5h16v11H8l-4 4z" /></Icon>
                Signalements
              </a>
            )}
          </>
        );
      }}
    />
  );
}
