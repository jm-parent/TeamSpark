import { useEffect, useState, type ReactNode } from 'react';
import AccountMenu, { type Account } from '@sparks/ui/AccountMenu';
import AppHeader from '@sparks/ui/AppHeader';
import LoginScreen from '@sparks/ui/LoginScreen';
import MagicCard from '@sparks/ui/MagicCard';
import ThemePicker from '@sparks/ui/ThemePicker';

type Me = Account;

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
    href: '/studio/',
    cta: 'Ouvrir Studio →',
  },
  {
    name: 'StoryBoard',
    text: 'Écrivez un script (scènes, durées, animations, thème), améliorez-le avec l’IA, puis visualisez le storyboard : une maquette animée par scène.',
    image: art(
      <>
        <rect x="14" y="20" width="40" height="28" rx="4" />
        <rect x="60" y="20" width="40" height="28" rx="4" />
        <rect x="106" y="20" width="40" height="28" rx="4" />
        <path d="M34 60v8m46-8v8m46-8v8M24 72h112" />
      </>,
    ),
    href: '/gen/',
    cta: 'Ouvrir StoryBoard →',
  },
  {
    name: 'Spark Wake',
    text: 'Transformez une photo en vidéo animée : déposez une image, choisissez un style parmi la bibliothèque Lemo-Opuscar, puis comparez avant et après.',
    image: art(
      <>
        <rect x="34" y="12" width="92" height="66" rx="8" />
        <path d="M34 45h92" />
        <path d="m70 30 22 12-22 12z" />
      </>,
    ),
    href: '/wake/',
    cta: 'Ouvrir Spark Wake →',
  },
];

function Shell({ children, right }: { children: ReactNode; right: ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-1/3 left-1/2 h-[80vh] w-[80vw] -translate-x-1/2 animate-aurora rounded-full opacity-90 blur-3xl"
        style={{ background: 'radial-gradient(closest-side, var(--glow-b), transparent), radial-gradient(closest-side, var(--glow-a), transparent)' }}
      />
      <div className="relative z-20">
        <AppHeader right={right} />
      </div>
      <main className="relative z-10">{children}</main>
    </div>
  );
}

function Login() {
  return (
    <LoginScreen
      right={<ThemePicker />}
      title={<>Vos outils d’équipe, <em>en un seul endroit</em></>}
      text="Une seule connexion GitHub pour Studio et StoryBoard. La génération utilise votre accès GitHub Copilot."
      loginHref={`/auth/login?next=${encodeURIComponent(location.pathname)}`}
    />
  );
}

function Home({ me }: { me: Me }) {
  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => location.reload());
  // Succès « lunettes » de Studio : se débloque en ouvrant TeamSpark.
  const unlockGlassesStar = () => void fetch('/studio/api/achievements/glasses-star', { method: 'POST', keepalive: true }).catch(() => {});

  return (
    <Shell right={<AccountMenu account={me} onLogout={logout} />}>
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
