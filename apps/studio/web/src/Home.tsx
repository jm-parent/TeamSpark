import type { ReactNode } from 'react';
import { unlock } from './achievementsStore';

const TEAMSPARK_URL = 'https://gentle-dune-0c9b64b03.2.azurestaticapps.net/';
// Variable de build Vite (lue depuis apps/studio/web/.env ou l'environnement du build)
const SPARKGEN_URL = (import.meta.env.VITE_SPARKGEN_URL as string | undefined) || 'http://localhost:5174';

const art = (children: ReactNode) => (
  <svg viewBox="0 0 160 90" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

const APPS: { name: string; text: string; image: ReactNode; href?: string; external?: boolean; cta: string }[] = [
  {
    name: 'TeamSpark',
    text: 'Vitrine des initiatives de l’équipe : découvrez les projets, leurs fonctionnalités et les personnes derrière.',
    image: <img src="/teamspark-logo.png" alt="" />,
    href: TEAMSPARK_URL,
    external: true,
    cta: 'Ouvrir TeamSpark ↗',
  },
  {
    name: 'TeamSpark Studio',
    text: 'Transformez votre initiative en vidéo de présentation : dépôt, dossier, présentation ou parcours à l’écran, l’IA fait le reste.',
    image: art(
      <>
        <rect x="30" y="14" width="100" height="62" rx="8" />
        <path d="m70 32 26 14-26 14z" />
        <path d="M44 84h72" />
      </>,
    ),
    href: '#/studio',
    cta: 'Ouvrir Studio →',
  },
  {
    name: 'SparkGen',
    text: 'Générez un storyboard puis une vidéo à partir d’un PowerPoint, d’un Word ou d’un contenu saisi à la main.',
    image: art(
      <>
        <rect x="14" y="20" width="40" height="28" rx="4" />
        <rect x="60" y="20" width="40" height="28" rx="4" />
        <rect x="106" y="20" width="40" height="28" rx="4" />
        <path d="M34 60v8m46-8v8m46-8v8M24 72h112" />
      </>,
    ),
    href: SPARKGEN_URL,
    external: true,
    cta: 'Ouvrir SparkGen ↗',
  },
];

export default function Home() {
  return (
    <div className="ts-form">
      <div>
        <h1>Vos applications</h1>
        <p className="lead">Choisissez l’outil que vous souhaitez utiliser.</p>
      </div>
      <div className="kind-cards app-cards">
        {APPS.map((a) => {
          const body = (
            <>
              <span className="app-thumb">{a.image}</span>
              <h2>
                {a.name}
                {!a.href && <span className="app-badge">Bientôt</span>}
              </h2>
              <p>{a.text}</p>
              <span className="kind-cta">{a.cta}</span>
            </>
          );
          return a.href ? (
            <a
              key={a.name}
              className="kind-card app-card"
              href={a.href}
              {...(a.external && { target: '_blank', rel: 'noopener noreferrer' })}
              onClick={a.href === TEAMSPARK_URL ? () => unlock('glasses-star') : undefined}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
                e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
              }}
            >
              {body}
            </a>
          ) : (
            <div key={a.name} className="kind-card app-card soon" aria-disabled="true">
              {body}
            </div>
          );
        })}
      </div>
    </div>
  );
}
