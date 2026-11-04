import { Fragment, useEffect, useState, type ReactNode } from 'react';
import AccountMenu, { type Account } from '@sparks/ui/AccountMenu';
import AppHeader from '@sparks/ui/AppHeader';

// Étapes du parcours, dans l'ordre : le fil d'Ariane les affiche toutes, l'étape courante est marquée.
const ETAPES = ['Image', 'Style', 'Consigne', 'Génération', 'Résultat'];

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

export function AppShell({ etape, children }: { etape: number; children: ReactNode }) {
  const me = useMe();
  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => window.location.assign('/'));

  return (
    <>
      <AppHeader
        app="Wake"
        appHref="/wake/"
        crumb={
          <>
            {ETAPES.map((label, i) => (
              <Fragment key={label}>
                {i > 0 && <span aria-hidden="true">/</span>}
                {i === etape ? <span aria-current="page">{label}</span> : <span>{label}</span>}
              </Fragment>
            ))}
          </>
        }
        right={me && <AccountMenu account={me} onLogout={logout} />}
      />
      <main className="app">{children}</main>
      <div className="version">v{__APP_VERSION__}</div>
    </>
  );
}
