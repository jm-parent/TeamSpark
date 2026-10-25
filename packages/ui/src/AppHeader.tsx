import type { ReactNode } from 'react';

// Entête commune à toutes les apps : « Sparks » ramène à l'accueil, le nom de l'app courante est en couleur d'accent.
export default function AppHeader({
  app,
  appHref,
  crumb,
  right,
}: {
  app?: string;
  appHref?: string;
  crumb?: ReactNode;
  right: ReactNode;
}) {
  return (
    <header className="bar">
      <span className="bar-start">
        <span className="brand">
          <a href="/" aria-label="Accueil Sparks">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M13 2 4 14h6l-1 8 9-12h-6z" />
            </svg>
            Sparks
          </a>
          {app && (
            <a className="brand-app" href={appHref} aria-label={`Accueil ${app}`}>
              {app}
            </a>
          )}
        </span>
        {crumb && <nav className="crumb" aria-label="Fil d'ariane">{crumb}</nav>}
      </span>
      {right}
    </header>
  );
}
