import { useEffect, useState, type ReactNode } from 'react';
import BorderBeam from '@sparks/ui/BorderBeam';
import MagicCard from '@sparks/ui/MagicCard';
import ProfileMenu from '@sparks/ui/ProfileMenu';
import ShimmerButton from '@sparks/ui/ShimmerButton';
import ThemePicker from '@sparks/ui/ThemePicker';

type Me = { login: string; name?: string };

const TEAMSPARK_URL = 'https://gentle-dune-0c9b64b03.2.azurestaticapps.net/';

const art = (children: ReactNode) => (
  <svg viewBox="0 0 160 90" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

const APPS: { name: string; text: string; image: ReactNode; href: string; external?: boolean; cta: string }[] = [
  {
    name: 'TeamSpark',
    text: 'Vitrine des initiatives de l’équipe : découvrez les projets, leurs fonctionnalités et les personnes derrière.',
    image: <img src="/teamspark-logo.png" alt="" />,
    href: TEAMSPARK_URL,
    external: true,
    cta: 'Ouvrir TeamSpark ↗',
  },
  {
    name: 'Studio',
    text: 'Transformez votre initiative en vidéo de présentation : dépôt, dossier, présentation ou parcours à l’écran, l’IA fait le reste.',
    image: art(
      <>
        <rect x="30" y="14" width="100" height="62" rx="8" />
        <path d="m70 32 26 14-26 14z" />
        <path d="M44 84h72" />
      </>,
    ),
    href: '/studio/#/studio',
    cta: 'Ouvrir Studio →',
  },
  {
    name: 'Gen',
    text: 'Générez un storyboard puis une vidéo à partir d’un PowerPoint, d’un Word ou d’un contenu saisi à la main.',
    image: art(
      <>
        <rect x="14" y="20" width="40" height="28" rx="4" />
        <rect x="60" y="20" width="40" height="28" rx="4" />
        <rect x="106" y="20" width="40" height="28" rx="4" />
        <path d="M34 60v8m46-8v8m46-8v8M24 72h112" />
      </>,
    ),
    href: '/gen/',
    cta: 'Ouvrir Gen →',
  },
];

const Brand = () => (
  <a href="/" className="flex items-center gap-2 font-title text-lg font-bold text-fg no-underline" aria-label="Accueil Sparks">
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="text-accent-text">
      <path fill="currentColor" d="M13 2 4 14h6l-1 8 9-12h-6z" />
    </svg>
    Sparks
  </a>
);

function Shell({ children, right }: { children: ReactNode; right: ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-1/3 left-1/2 h-[80vh] w-[80vw] -translate-x-1/2 animate-aurora rounded-full opacity-90 blur-3xl"
        style={{ background: 'radial-gradient(closest-side, var(--glow-b), transparent), radial-gradient(closest-side, var(--glow-a), transparent)' }}
      />
      <header className="relative z-20 flex items-center justify-between border-b border-line px-6 py-4">
        <Brand />
        {right}
      </header>
      <main className="relative z-10">{children}</main>
    </div>
  );
}

const GitHubMark = () => (
  <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
    <path
      fill="currentColor"
      d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"
    />
  </svg>
);

function Login() {
  return (
    <Shell right={<ThemePicker />}>
      <div className="grid place-items-center px-6 py-16">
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
      </div>
    </Shell>
  );
}

function Home({ me }: { me: Me }) {
  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => location.reload());
  // Succès « lunettes » de Studio : se débloque en ouvrant TeamSpark.
  const unlockGlassesStar = () => void fetch('/studio/api/achievements/glasses-star', { method: 'POST', keepalive: true }).catch(() => {});

  return (
    <Shell right={<ProfileMenu name={me.name || me.login} login={me.login} onLogout={logout} />}>
      <div className="mx-auto grid max-w-5xl gap-8 px-6 py-12">
        <div>
          <h1 className="font-title text-3xl font-bold">Vos applications</h1>
          <p className="mt-2 text-fg-2">Choisissez l’outil que vous souhaitez utiliser.</p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {APPS.map((a) => (
            <MagicCard
              key={a.name}
              href={a.href}
              {...(a.external && { target: '_blank', rel: 'noopener noreferrer' })}
              onClick={a.href === TEAMSPARK_URL ? unlockGlassesStar : undefined}
            >
              <span className="grid h-36 place-items-center overflow-hidden rounded-lg border border-accent-line bg-accent-soft text-accent-text [&_img]:max-h-30 [&_img]:max-w-[70%] [&_img]:object-contain [&_svg]:max-h-30 [&_svg]:max-w-[70%]">
                {a.image}
              </span>
              <h2 className="font-title text-xl font-bold">{a.name}</h2>
              <p className="text-sm leading-relaxed text-fg-2">{a.text}</p>
              <span className="text-sm font-semibold text-accent-text">{a.cta}</span>
            </MagicCard>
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
  return me === 'out' ? <Login /> : <Home me={me} />;
}
