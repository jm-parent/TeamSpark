import { useEffect, useRef, useState, type ReactNode } from 'react';
import ThemePicker from './ThemePicker';

export type Account = { login: string; name?: string; admin?: boolean };

const initials = (label: string) => {
  const parts = label.split(/[\s_.-]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : label.slice(0, 2)).toUpperCase();
};

export function AccountIcon({ children }: { children: ReactNode }) {
  return (
    <svg className="account-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

type Props = {
  account: Account;
  onLogout: () => void;
  onThemeChange?: () => void;
  onOpenChange?: (open: boolean) => void;
  // Ligne d'information propre à l'app (ex. moteur d'IA de Studio), à côté de « Connecté ».
  meta?: ReactNode;
  // Bloc affiché entre l'identité et les entrées du menu (ex. quota de Studio).
  before?: ReactNode;
  // Entrées propres à l'app, après le thème ; `close` referme le menu.
  items?: (close: () => void) => ReactNode;
};

// Menu du compte commun à toutes les apps : identité, rôle, thème, entrées de l'app, déconnexion.
export default function AccountMenu({ account, onLogout, onThemeChange, onOpenChange, meta, before, items }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => onOpenChange?.(open), [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => root.current?.contains(e.target as Node) || setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (setOpen(false), trigger.current?.focus());
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc));
  }, [open]);

  const name = account.name || account.login;
  const role = account.admin ? 'Admin' : 'Utilisateur';
  const close = () => setOpen(false);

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
              <span>{meta}</span>
              <span className="account-ok">Connecté</span>
            </div>
          </section>

          {before}

          <nav className="account-items" aria-label="Paramètres">
            <div className="account-row">
              <span>
                <AccountIcon><circle cx="12" cy="12" r="9" /><path d="M12 3v18M12 3a9 9 0 0 1 0 18" /></AccountIcon>
                Thème d’affichage
              </span>
              <ThemePicker onChange={onThemeChange} />
            </div>
            {items?.(close)}
          </nav>

          <button type="button" className="account-out" onClick={() => (close(), onLogout())}>
            <AccountIcon><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></AccountIcon>
            Se déconnecter
          </button>
        </div>
      )}
    </div>
  );
}
