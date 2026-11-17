import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDataTransferHorizontalIcon, Logout03Icon } from '@hugeicons/core-free-icons';
import ClickSpark from './bits/ClickSpark';
import ShinyText from './bits/ShinyText';
import { Backdrop, type Ambiance } from './Backdrop';
import { switchUi, UI_LABEL } from './uiMode';

export type Vue = 'parcours' | 'video' | 'historique' | 'stats';

type Account = { login: string; name?: string; admin?: boolean };

// Identité et rôle viennent du gateway Sparks ; sans session, on passe par la connexion unique.
function useMe() {
  const [me, setMe] = useState<Account>();
  useEffect(() => {
    fetch('/api/sparks/me')
      .then((r) => {
        if (r.status === 401) window.location.assign(`/auth/login?next=${encodeURIComponent(window.location.pathname)}`);
        return r.ok ? r.json() : Promise.reject();
      })
      .then(setMe)
      .catch(() => {});
  }, []);
  return me;
}

const initials = (label: string) => {
  const parts = label.split(/[\s_.-]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : label.slice(0, 2)).toUpperCase();
};

function AccountMenu({ account }: { account: Account }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => root.current?.contains(e.target as Node) || setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const name = account.name || account.login;
  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => window.location.assign('/'));

  return (
    <div className="account" ref={root}>
      <button ref={trigger} type="button" className="account-btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>{name}</span>
        <span className="account-avatar" aria-hidden="true">
          {initials(name)}
        </span>
      </button>
      {open && (
        <div className="account-pop">
          <header>
            <strong>{name}</strong>
            <span>{account.admin ? 'Administrateur' : 'Utilisateur'} · {account.login}</span>
          </header>
          <button type="button" onClick={logout}>
            <HugeiconsIcon icon={Logout03Icon} />
            Se déconnecter
          </button>
        </div>
      )}
    </div>
  );
}

// Bobine stylisée : le repère de la marque.
function ReelMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="16" cy="16" r="13" />
      <circle cx="16" cy="16" r="2.5" fill="currentColor" stroke="none" />
      {[0, 72, 144, 216, 288].map((a) => (
        <circle key={a} cx={16 + 7.5 * Math.cos((a * Math.PI) / 180)} cy={16 + 7.5 * Math.sin((a * Math.PI) / 180)} r="2.6" />
      ))}
    </svg>
  );
}

export function AppShell({
  vue,
  onVue,
  ambiance,
  children,
}: {
  vue: Vue;
  onVue: (vue: Vue) => void;
  ambiance: Ambiance;
  children: ReactNode;
}) {
  const me = useMe();
  const tabs: [Vue, string][] = [
    ['parcours', 'Créer'],
    ['video', 'Vidéo'],
    ['historique', 'Historique'],
    ...(me?.admin ? [['stats', 'Statistiques'] as [Vue, string]] : []),
  ];

  return (
    <>
      <Backdrop ambiance={ambiance} />
      <div className="shell">
        <header className="topbar">
          <a className="brand" href="/wake/">
            <ReelMark />
            <ShinyText className="brand-name" text="Wake" color="#efe7da" shineColor="#ffb547" speed={4} delay={3} />
          </a>
          <nav className="nav" aria-label="Sections de Wake">
            {tabs.map(([id, label]) => (
              <button key={id} type="button" aria-current={vue === id ? 'page' : undefined} onClick={() => onVue(id)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="topbar-end">
            <button
              type="button"
              className="ui-switch"
              title={`Passer à l’interface ${UI_LABEL.classic}`}
              aria-label={`Passer à l’interface ${UI_LABEL.classic}`}
              onClick={() => switchUi('classic')}
            >
              <HugeiconsIcon icon={ArrowDataTransferHorizontalIcon} />
              <span>{UI_LABEL.classic}</span>
            </button>
            {me && <AccountMenu account={me} />}
          </div>
        </header>
        <ClickSpark sparkColor={['#ffb547', '#fff1d6']} sparkCount={8} sparkRadius={18} sparkSize={8} duration={420}>
          <main className="page">{children}</main>
        </ClickSpark>
      </div>
      <div className="version">v{__APP_VERSION__}</div>
    </>
  );
}
