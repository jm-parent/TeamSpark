import { useRef } from 'react';
import SparkyArt from './SparkyArt';
import { COLORS, DEFAULT_PREFS, GLASSES, HATS, setPrefs, useSparky } from './sparkyStore';

export default function SparkySettings() {
  const { prefs } = useSparky();
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button type="button" className="link" onClick={() => dialog.current?.showModal()}>Sparky</button>
      <dialog ref={dialog} className="sparky-dialog" aria-labelledby="sparky-title" onClick={(e) => e.target === dialog.current && dialog.current.close()}>
        <h2 id="sparky-title">Personnaliser Sparky</h2>
        <div className="sparky-preview">
          <SparkyArt prefs={prefs} size={6} />
        </div>
        <fieldset className="sparky-colors">
          <legend>Couleur</legend>
          {COLORS.map((c) => (
            <label key={c.id} className="sp-swatch" title={c.label}>
              <input type="radio" name="sparky-color" checked={prefs.color === c.id} onChange={() => setPrefs({ color: c.id })} />
              <span style={{ background: c.body }} />
              <small>{c.label}</small>
            </label>
          ))}
        </fieldset>
        <label>
          Chapeau
          <select value={prefs.hat} onChange={(e) => setPrefs({ hat: e.target.value })}>
            {HATS.map((h) => <option key={h.id} value={h.id}>{h.label}</option>)}
          </select>
        </label>
        <label>
          Lunettes
          <select value={prefs.glasses} onChange={(e) => setPrefs({ glasses: e.target.value })}>
            {GLASSES.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={prefs.visible} onChange={(e) => setPrefs({ visible: e.target.checked })} /> Afficher Sparky (sinon, les messages restent dans la page)
        </label>
        <div className="sparky-dialog-actions">
          <button type="button" className="btn ghost" onClick={() => setPrefs(DEFAULT_PREFS)}>Réinitialiser</button>
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Fermer</button>
        </div>
      </dialog>
    </>
  );
}
