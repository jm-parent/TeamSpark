import { useEffect, useState } from 'react';
import AccountMenu, { type Account } from '@sparks/ui/AccountMenu';
import AppHeader from '@sparks/ui/AppHeader';
import { cancelJob, getAccess, getJob, type Access, type HistoryItem, openHistory } from './api.ts';
import { ScriptScreen } from './screens/ScriptScreen.tsx';
import { StoryboardScreen } from './screens/StoryboardScreen.tsx';
import { VideoScreen } from './screens/VideoScreen.tsx';
import { HistoryScreen } from './screens/HistoryScreen.tsx';
import { AdminStatsScreen } from './screens/AdminStatsScreen.tsx';
import { AccessRequestsScreen } from './screens/AccessRequestsScreen.tsx';
import { BetaGate } from './screens/BetaGate.tsx';

type View = 'script' | 'history' | 'stats' | 'requests';

const newSessionId = (): string => crypto.randomUUID();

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

export function App() {
  // Le script et la session vivent ici : « Modifier le script » retrouve le texte, et l'historique peut le reprendre.
  const [script, setScript] = useState('');
  const [sessionId, setSessionId] = useState(newSessionId);
  const [jobId, setJobId] = useState<string | null>(null);
  // Écran vidéo (récapitulatif, rendu, résultat) affiché à la place du storyboard pour le même job.
  const [video, setVideo] = useState(false);
  const [view, setView] = useState<View>('script');
  const me = useMe();
  // Accès (administrateur, liste blanche, demande en cours) : sans accès autorisé, la popup bêta bloque l'écran.
  const [access, setAccess] = useState<Access>();
  useEffect(() => {
    getAccess().then(setAccess).catch(() => {});
  }, []);

  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => window.location.assign('/'));

  const show = (next: View) => {
    setJobId(null);
    setVideo(false);
    setView(next);
  };

  // Quitter l'édition annule la génération en cours (sans effet sur un job terminé).
  const leaveStoryboard = () => {
    if (jobId) cancelJob(jobId).catch(() => {});
    setJobId(null);
    setVideo(false);
  };

  // Brouillon : reprise du script et de sa session. Génération en cours : on la rejoint.
  // Archive : remise en mémoire du job, avec une nouvelle session pour que les modifications forment un brouillon à part.
  const openItem = async (item: HistoryItem) => {
    if (item.kind === 'draft') {
      setScript(item.script ?? '');
      setSessionId(item.id);
    } else {
      if (item.kind === 'archive') {
        await openHistory(item.id);
        const job = await getJob(item.id).catch(() => null);
        if (job?.storyboard) setScript(job.storyboard.script);
        setSessionId(newSessionId());
      }
      setJobId(item.id);
    }
    setView('script');
  };

  return (
    <>
      <AppHeader
        app="StoryBoard"
        appHref="/gen/"
        crumb={
          jobId && (
            <>
              <button type="button" onClick={leaveStoryboard}>
                Script
              </button>
              <span aria-hidden="true">/</span>
              {video ? (
                <>
                  <button type="button" onClick={() => setVideo(false)}>
                    Storyboard
                  </button>
                  <span aria-hidden="true">/</span>
                  <span aria-current="page">Vidéo</span>
                </>
              ) : (
                <span aria-current="page">Storyboard</span>
              )}
            </>
          )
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
                      show('history');
                    }}
                  >
                    Historique
                  </button>
                  {me.admin && (
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        show('stats');
                      }}
                    >
                      Statistiques de consommation
                    </button>
                  )}
                  {me.admin && (
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        show('requests');
                      }}
                    >
                      Demandes d'accès
                    </button>
                  )}
                </>
              )}
            />
          )
        }
      />
      <main className={jobId ? 'app wide' : 'app'}>
        {jobId && video ? (
          <VideoScreen key={`video-${jobId}`} jobId={jobId} onBack={() => setVideo(false)} />
        ) : jobId ? (
          <StoryboardScreen key={jobId} jobId={jobId} onLeave={leaveStoryboard} onVideo={() => setVideo(true)} />
        ) : view === 'history' ? (
          <HistoryScreen onBack={() => setView('script')} onOpen={openItem} />
        ) : view === 'stats' ? (
          <AdminStatsScreen onBack={() => setView('script')} />
        ) : view === 'requests' ? (
          <AccessRequestsScreen onBack={() => setView('script')} />
        ) : (
          <ScriptScreen
            script={script}
            sessionId={sessionId}
            onScript={setScript}
            onCreated={(id) => {
              setSessionId(newSessionId());
              setJobId(id);
            }}
          />
        )}
      </main>
      {access && !access.allowed && (
        <BetaGate
          request={access.request}
          onSent={(r) => setAccess((a) => a && { ...a, request: r })}
          onBack={() => window.location.assign('/')}
        />
      )}
      <div className="version">v{__APP_VERSION__}</div>
    </>

  );
}

