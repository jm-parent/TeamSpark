export default function Brand() {
  return (
    <span className="brand">
      <a href="/" aria-label="Accueil Sparks">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="currentColor" d="M13 2 4 14h6l-1 8 9-12h-6z" />
        </svg>
        Sparks
      </a>
      <a className="brand-app" href="#/studio" aria-label="Accueil Studio">Studio</a>
    </span>
  );
}
