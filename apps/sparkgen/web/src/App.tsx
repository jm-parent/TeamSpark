import { useEffect, useState } from 'react';
import AccountMenu, { type Account } from '@sparks/ui/AccountMenu';
import AppHeader from '@sparks/ui/AppHeader';
import { ScriptScreen } from './ScriptScreen.tsx';
import { StoryboardScreen } from './StoryboardScreen.tsx';
import { UsageScreen } from './UsageScreen.tsx';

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
  // Le script vit ici : « Modifier le script » depuis le storyboard le retrouve tel quel.
  const [script, setScript] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);
  const [showUsage, setShowUsage] = useState(false);
  const me = useMe();

  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => window.location.assign('/'));

  return (
    <>
      <AppHeader app="StoryBoard" appHref="/gen/" right={me && <AccountMenu account={me} onLogout={logout} />} />
      <main className={jobId ? 'app wide' : 'app'}>
        {jobId ? (
          <StoryboardScreen key={jobId} jobId={jobId} onBack={() => setJobId(null)} />
        ) : showUsage ? (
          <UsageScreen onBack={() => setShowUsage(false)} />
        ) : (
          <ScriptScreen script={script} onScript={setScript} onCreated={setJobId} onUsage={() => setShowUsage(true)} />
        )}
      </main>
    </>
  );
}

