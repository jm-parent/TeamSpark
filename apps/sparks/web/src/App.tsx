import { useEffect, useState } from 'react';
import BorderBeam from '@sparks/ui/BorderBeam';
import ShimmerButton from '@sparks/ui/ShimmerButton';
import ThemePicker from '@sparks/ui/ThemePicker';

type Me = { login: string; name?: string };

const TOOLS = [
  {
    href: '/studio/',
    name: 'Studio',
    text: 'Transformez une initiative (dépôt, dossier, présentation, parcours à l’écran) en fiche project.md, logo et vidéo.',
  },
  {
    href: '/gen/',
    name: 'Gen',
    text: 'Générez un storyboard puis une vidéo à partir d’un PowerPoint, d’un Word ou d’un texte saisi à la main.',
  },
];

const GitHubMark = () => (
  <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
    <path
      fill="currentColor"
      d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"
    />
  </svg>
);

function Shell({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-1/3 left-1/2 h-[80vh] w-[80vw] -translate-x-1/2 animate-aurora rounded-full opacity-90 blur-3xl"
        style={{ background: 'radial-gradient(closest-side, var(--glow-b), transparent), radial-gradient(closest-side, var(--glow-a), transparent)' }}
      />
      <header className="relative z-10 flex items-center justify-between border-b border-line px-6 py-3">
        <span className="font-title text-lg font-bold">
          <span className="text-accent">⚡</span> Sparks
        </span>
        <div className="flex items-center gap-4">
          {right}
          <ThemePicker />
        </div>
      </header>
      <main className="relative z-10 grid place-items-center px-6 py-16">{children}</main>
    </div>
  );
}

function Login() {
  return (
    <Shell>
      <section className="relative w-full max-w-md rounded-2xl border border-line bg-panel/80 p-8 shadow-[var(--shadow)] backdrop-blur">
        <h1 className="font-title text-3xl font-bold leading-tight">
          Vos outils d’équipe, <em className="not-italic text-accent-text">en un seul endroit</em>
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-fg-2">
          Une seule connexion GitHub pour Studio et Gen. La génération utilise votre accès GitHub Copilot.
        </p>
        <ShimmerButton className="mt-6 w-full" href={`/auth/login?next=${encodeURIComponent(location.pathname)}`}>
          <GitHubMark />
          Se connecter avec GitHub
        </ShimmerButton>
        <p className="mt-6 border-t border-line pt-4 text-xs text-fg-2">
          Aucune autorisation superflue requise. Vos dépôts privés restent strictement confidentiels.
        </p>
        <BorderBeam size={120} duration={10} />
      </section>
    </Shell>
  );
}

function Launcher({ me }: { me: Me }) {
  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => location.reload());
  return (
    <Shell
      right={
        <span className="flex items-center gap-3 text-sm text-fg-2">
          {me.name ?? me.login}
          <button type="button" onClick={logout} className="cursor-pointer rounded-lg border border-line bg-transparent px-3 py-1 text-fg-2 hover:text-fg">
            Se déconnecter
          </button>
        </span>
      }
    >
      <div className="w-full max-w-3xl">
        <h1 className="font-title text-3xl font-bold">Bonjour {me.name?.split(' ')[0] ?? me.login}</h1>
        <p className="mt-2 text-fg-2">Choisissez l’outil que vous souhaitez utiliser.</p>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {TOOLS.map((t) => (
            <a
              key={t.name}
              href={t.href}
              className="group relative block rounded-2xl border border-line bg-panel/80 p-6 text-inherit no-underline shadow-[var(--shadow)] transition-transform hover:-translate-y-1"
            >
              <h2 className="font-title text-2xl font-bold">{t.name}</h2>
              <p className="mt-3 text-sm leading-relaxed text-fg-2">{t.text}</p>
              <span className="mt-5 inline-block text-sm font-semibold text-accent-text">Ouvrir {t.name} →</span>
              <BorderBeam size={90} duration={12} className="opacity-0 group-hover:opacity-100" />
            </a>
          ))}
        </div>
      </div>
    </Shell>
  );
}

export default function App() {
  const [me, setMe] = useState<Me | 'loading' | 'out'>('loading');

  useEffect(() => {
    fetch('/api/sparks/me')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setMe)
      .catch(() => setMe('out'));
  }, []);

  if (me === 'loading') return null;
  return me === 'out' ? <Login /> : <Launcher me={me} />;
}
