import { useRef } from 'react';
import SparkyArt from './SparkyArt';
import { COLORS, DEFAULT_PREFS, GLASSES, HATS, setPrefs, useSparky } from './sparkyStore';

type AccessoryOption = { id: string; label: string };

export function AccessoryPicker({ legend, name, items, value, icons, onChange }: {
  legend: string;
  name: string;
  items: readonly AccessoryOption[];
  value: string;
  icons: Readonly<Record<string, string>>;
  onChange: (id: string) => void;
}) {
  return (
    <fieldset className="sparky-accessory-picker">
      <legend>{legend}</legend>
      <div className="sparky-accessory-options">
        {items.map((item) => (
          <label key={item.id} className="sp-option">
            <input type="radio" name={name} value={item.id} checked={value === item.id} onChange={() => onChange(item.id)} />
            <span className="sp-option-icon" aria-hidden="true">{icons[item.id]}</span>
            <span className="sp-option-label">{item.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const HAT_ICONS: Record<(typeof HATS)[number]['id'], string> = {
  none: '⊘',
  cap: '🧢',
  wizard: '🧙',
  crown: '👑',
  party: '🎉',
};
const GLASSES_ICONS: Record<(typeof GLASSES)[number]['id'], string> = {
  none: '⊘',
  round: '👓',
  sun: '🕶️',
};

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
        <AccessoryPicker legend="Chapeau" name="sparky-hat" items={HATS} value={prefs.hat} icons={HAT_ICONS} onChange={(hat) => setPrefs({ hat })} />
        <AccessoryPicker legend="Lunettes" name="sparky-glasses" items={GLASSES} value={prefs.glasses} icons={GLASSES_ICONS} onChange={(glasses) => setPrefs({ glasses })} />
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
