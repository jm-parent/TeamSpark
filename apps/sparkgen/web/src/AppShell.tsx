import { Fragment, useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import AccountMenu, { type Account } from '@sparks/ui/AccountMenu';
import AppHeader from '@sparks/ui/AppHeader';
import { getJob, type HistoryItem, openHistory } from './api.ts';
import { cheminJob, ecranDuJob, newSessionId, type EcranJob } from './paths.ts';

// Étapes du parcours, dans l'ordre : le fil d'Ariane les affiche toutes.
const ETAPES: { label: string; ecran?: EcranJob }[] = [
  { label: 'Script' },
  { label: 'Design', ecran: 'design' },
  { label: 'Storyboard', ecran: 'timeline' },
  { label: 'Vidéo', ecran: 'video' },
];

// Ce que les écrans enfants reçoivent du layout (script en cours de rédaction, ouverture depuis l'historique).
export type ShellContext = {
  script: string;
  setScript: (script: string) => void;
  sessionId: string;
  setSessionId: (id: string) => void;
  openItem: (item: HistoryItem) => Promise<void>;
};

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

export function AppShell() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // Le script et la session vivent ici : « Modifier le script » retrouve le texte, et l'historique peut le reprendre.
  const [script, setScript] = useState('');
  const [sessionId, setSessionId] = useState(newSessionId);
  const me = useMe();
  const onJob = pathname.startsWith('/jobs/');
  const jobId = onJob ? pathname.split('/')[2] : '';
  const etapeCourante = !onJob ? 0 : /\/video$/.test(pathname) ? 3 : /\/design$/.test(pathname) ? 1 : 2;

  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => window.location.assign('/'));

  // Brouillon : reprise du script et de sa session. Génération en cours : on la rejoint.
  // Archive : remise en mémoire du job, avec une nouvelle session pour que les modifications forment un brouillon à part.
  // L'écran s'ouvre à l'étape enregistrée côté serveur.
  const openItem = async (item: HistoryItem) => {
    if (item.kind === 'draft') {
      setScript(item.script ?? '');
      setSessionId(item.id);
      navigate('/');
      return;
    }
    if (item.kind === 'job') {
      navigate(`/jobs/${encodeURIComponent(item.id)}`);
      return;
    }
    const { etape } = await openHistory(item.id);
    const job = await getJob(item.id).catch(() => null);
    if (job?.storyboard) setScript(job.storyboard.script);
    setSessionId(newSessionId());
    navigate(cheminJob(item.id, ecranDuJob(etape)));
  };

  const context: ShellContext = { script, setScript, sessionId, setSessionId, openItem };

  return (
    <>
      <AppHeader
        app="StoryBoard"
        appHref="/gen/"
        crumb={
          <>
            {ETAPES.map((etape, i) => {
              const href = i === 0 ? '/' : etape.ecran && jobId ? cheminJob(jobId, etape.ecran) : undefined;
              return (
                <Fragment key={etape.label}>
                  {i > 0 && <span aria-hidden="true">/</span>}
                  {i === etapeCourante ? (
                    <span aria-current="page">{etape.label}</span>
                  ) : i < etapeCourante && href ? (
                    <Link to={href}>{etape.label}</Link>
                  ) : (
                    <span>{etape.label}</span>
                  )}
                </Fragment>
              );
            })}
          </>
        }
        right={
          me && (
            <AccountMenu
              account={me}
              onLogout={logout}
              items={(close) => (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      navigate('/historique');
                    }}
                  >
                    Historique
                  </button>
                  {me.admin && (
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        navigate('/statistiques');
                      }}
                    >
                      Statistiques de consommation
                    </button>
                  )}
                </>
              )}
            />
          )
        }
      />
      <main className={onJob ? 'app wide' : 'app'}>
        <Outlet context={context} />
      </main>
      <div className="version">v{__APP_VERSION__}</div>
    </>
  );
}
