import { useEffect, useRef, useState } from 'react';
import ThemePicker from './ThemePicker';

const initials = (label: string) => {
  const parts = label.split(/[\s_.-]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : label.slice(0, 2)).toUpperCase();
};

// Menu de profil en haut à droite : identité, thème, déconnexion.
export default function ProfileMenu({ name, login, onLogout }: { name: string; login: string; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => root.current?.contains(e.target as Node) || setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (setOpen(false), trigger.current?.focus());
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc));
  }, [open]);

  return (
    <div className="relative" ref={root}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-field py-1 pl-1 pr-3 text-fg"
      >
        <span className="grid size-8 place-items-center rounded-full bg-accent text-xs font-bold text-on-accent" aria-hidden="true">
          {initials(name)}
        </span>
        <span className="text-sm font-semibold">{name}</span>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div role="dialog" aria-label="Mon compte" className="absolute right-0 top-full z-50 mt-2 grid w-80 gap-3 rounded-xl border border-line bg-panel p-3 shadow-[var(--shadow)]">
          <div className="flex items-center gap-3 rounded-lg bg-accent-soft p-3">
            <span className="grid size-10 place-items-center rounded-full bg-accent font-bold text-on-accent" aria-hidden="true">
              {initials(name)}
            </span>
            <div className="grid min-w-0">
              <b className="truncate">{name}</b>
              <code className="truncate text-xs text-fg-2">{login}</code>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 px-1 text-sm text-fg-2">
            Thème d’affichage
            <ThemePicker />
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="cursor-pointer rounded-lg border-t border-line bg-transparent px-3 py-2 text-left text-sm text-danger"
          >
            Se déconnecter
          </button>
        </div>
      )}
    </div>
  );
}
