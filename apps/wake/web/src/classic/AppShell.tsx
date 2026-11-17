import { Fragment, useEffect, useState, type ReactNode } from 'react';
import AccountMenu, { AccountIcon, type Account } from '@sparks/ui/AccountMenu';
import AppHeader from '@sparks/ui/AppHeader';
import { Button } from '@sparks/ui/Button';
import { switchUi, UI_LABEL } from '../uiMode';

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

export function AppShell({
  etape,
  page,
  onStats,
  onHistory,
  onVideo,
  children,
}: {
  etape: number | null;
  page?: string;
  onStats?: () => void;
  onHistory?: () => void;
  onVideo?: () => void;
  children: ReactNode;
}) {
  const me = useMe();
  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => window.location.assign('/'));

  return (
    <>
      <AppHeader
        app="Wake"
        appHref="/wake/"
        crumb={
          etape === null ? (
            <span aria-current="page">{page}</span>
          ) : (
            <>
              {ETAPES.map((label, i) => (
                <Fragment key={label}>
                  {i > 0 && <span aria-hidden="true">/</span>}
                  {i === etape ? <span aria-current="page">{label}</span> : <span>{label}</span>}
                </Fragment>
              ))}
            </>
          )
        }
        right={
          <>
            <Button
              appearance="secondary"
              size="small"
              title={`Passer à l’interface ${UI_LABEL.bits}`}
              aria-label={`Passer à l’interface ${UI_LABEL.bits}`}
              onClick={() => switchUi('bits')}
            >
              {UI_LABEL.bits}
            </Button>
            {me && (
              <AccountMenu
                account={me}
                onLogout={logout}
                items={(close) => (
                  <>
                    {onVideo && (
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          onVideo();
                        }}
                      >
                        <AccountIcon>
                          <path d="M4 6h11v12H4zM15 10l5-3v10l-5-3" />
                        </AccountIcon>
                        Vidéo
                      </button>
                    )}
                    {onHistory && (
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          onHistory();
                        }}
                      >
                        <AccountIcon>
                          <path d="M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5" />
                        </AccountIcon>
                        Historique
                      </button>
                    )}
                    {me.admin && onStats && (
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          onStats();
                        }}
                      >
                        <AccountIcon>
                          <path d="M4 20V10M10 20V4M16 20v-6M22 20H2" />
                        </AccountIcon>
                        Statistiques
                      </button>
                    )}
                  </>
                )}
              />
            )}
          </>
        }
      />
      <main className="app">{children}</main>
      <div className="version">v{__APP_VERSION__}</div>
    </>
  );
}

