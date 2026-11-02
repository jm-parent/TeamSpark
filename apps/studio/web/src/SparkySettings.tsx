import { Button } from '@sparks/ui/Button';
import SparkyArt from './SparkyArt';
import useModal from './useModal';
import { unlock } from './achievementsStore';
import { BUBBLE_SCALE, COLORS, DEFAULT_PREFS, GLASSES, HATS, isLocked, setPrefs as savePrefs, useSparky, type Accessory, type Prefs } from './sparkyStore';

const setPrefs = (patch: Partial<Prefs>) => (savePrefs(patch), unlock('stylist'));

export function AccessoryPicker({ legend, name, items, value, icons, onChange }: {
  legend: string;
  name: string;
  items: readonly Accessory[];
  value: string;
  icons: Readonly<Record<string, string>>;
  onChange: (id: string) => void;
}) {
  return (
    <fieldset className="sparky-accessory-picker">
      <legend>{legend}</legend>
      <div className="sparky-accessory-options">
        {items.map((item) => {
          const locked = isLocked(item);
          return (
            <label key={item.id} className={`sp-option${locked ? ' locked' : ''}`} title={locked ? 'Secret : à débloquer avec un succès' : undefined}>
              <input type="radio" name={name} value={item.id} checked={value === item.id} disabled={locked} onChange={() => onChange(item.id)} />
              <span className="sp-option-icon" aria-hidden="true">{locked ? '?' : icons[item.id]}</span>
              <span className="sp-option-label">{locked ? '???' : item.label}</span>
            </label>
          );
        })}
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
  hardhat: '⛑️',
  beret: '🎨',
  mortar: '🎓',
  explorer: '🧭',
  miner: '⛏️',
  headlamp: '💡',
  dollar: '💲',
};
const GLASSES_ICONS: Record<(typeof GLASSES)[number]['id'], string> = {
  none: '⊘',
  round: '👓',
  sun: '🕶️',
  star: '🤩',
  sleep: '😴',
  pirate: '🏴‍☠️',
};

export default function SparkySettings({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { prefs } = useSparky();
  const modal = useModal(open, onClose);

  return (
    <dialog {...modal} className="sparky-dialog" aria-labelledby="sparky-title">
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
      <label className="sparky-bubble-size">
        <span>Taille des bulles · {Math.round(prefs.bubbleScale * 100)} %</span>
        <input type="range" min={BUBBLE_SCALE.min} max={BUBBLE_SCALE.max} step={BUBBLE_SCALE.step} value={prefs.bubbleScale} onChange={(e) => setPrefs({ bubbleScale: Number(e.target.value) })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={prefs.visible} onChange={(e) => setPrefs({ visible: e.target.checked })} /> Afficher Sparky (sinon, les messages restent dans la page)
      </label>
      <div className="sparky-dialog-actions">
        <Button type="button" appearance="ghost" onClick={() => setPrefs(DEFAULT_PREFS)}>Réinitialiser</Button>
        <Button type="button" onClick={onClose}>Fermer</Button>
      </div>
    </dialog>
  );
}
