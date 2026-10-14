import { useEffect, useState } from 'react';
import AccountMenu from './AccountMenu';
import Brand from './Brand';
import Admin from './Admin';
import { clearDraft } from './draft';
import JobScreen from './JobScreen';
import Login from './Login';
import NewJob from './NewJob';
import Settings from './Settings';
import Sparky from './Sparky';
import SparkySettings from './SparkySettings';

type Auth = 'loading' | 'out' | { login: string; name?: string; admin?: boolean; foundry?: boolean; engine?: 'copilot' | 'foundry' };

const idFromHash = () => location.hash.match(/^#\/job\/([\w-]+)$/)?.[1];
const editFromHash = () => location.hash.match(/^#\/edit\/([\w-]+)$/)?.[1];
const adminFromHash = () => location.hash === '#/admin';

export default function App() {
  const [auth, setAuth] = useState<Auth>('loading');
  const [jobId, setJobId] = useState(idFromHash());
  const [editId, setEditId] = useState(editFromHash());
  const [admin, setAdmin] = useState(adminFromHash());
  const [dialog, setDialog] = useState<'sparky' | 'engine'>();

  useEffect(() => {
    fetch('/api/me')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((u: Exclude<Auth, 'loading' | 'out'>) => setAuth(u))
      .catch(() => setAuth('out'));
    const onHash = () => (setJobId(idFromHash()), setEditId(editFromHash()), setAdmin(adminFromHash()));
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  const logout = () =>
    fetch('/auth/logout', { method: 'POST' }).then(() => {
      if (typeof auth === 'object') clearDraft(auth.login); // le brouillon ne reste pas sur un poste partagé
      setAuth('out');
    });
  const reset = () => (location.hash = '');

  if (auth === 'loading') return null;
  if (auth === 'out')
    return (
      <>
        <Login />
        <div className="version">v{__APP_VERSION__}</div>
      </>
    );

  return (
    <div className="app">
      <header className="bar">
        <Brand />
        <AccountMenu account={auth} onLogout={logout} onSparky={() => setDialog('sparky')} onEngine={() => setDialog('engine')} />
      </header>
      <SparkySettings open={dialog === 'sparky'} onClose={() => setDialog(undefined)} />
      {auth.foundry && <Settings engine={auth.engine ?? 'copilot'} open={dialog === 'engine'} onClose={() => setDialog(undefined)} />}
      <main className="app-main">
        {admin && auth.admin ? (
          <Admin onBack={reset} />
        ) : jobId ? (
          <JobScreen id={jobId} onReset={reset} />
        ) : (
          <NewJob login={auth.login} editId={editId} onStarted={(id) => (location.hash = `#/job/${id}`)} />
        )}
      </main>
      <div className="version">v{__APP_VERSION__}</div>
      <Sparky />
    </div>
  );
}
