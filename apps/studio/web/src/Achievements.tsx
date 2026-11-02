import { useEffect } from 'react';
import { Button } from '@sparks/ui/Button';
import { IconButton } from '@sparks/ui/IconButton';
import { ACHIEVEMENTS, dismissToast, equip, useAchievements, type Achievement } from './achievementsStore';
import { GLASSES, HATS, useSparky } from './sparkyStore';
import useModal from './useModal';

const rewardLabel = (a: Achievement) => {
  const r = a.reward;
  if (!r) return undefined;
  const item = (r.slot === 'hat' ? HATS : GLASSES).find((x) => x.id === r.id);
  return `${r.slot === 'hat' ? 'Chapeau' : 'Lunettes'} : ${item?.label ?? r.id}`;
};

const TOAST_MS = 9_000;

export function AchievementToast() {
  const { toasts } = useAchievements();
  const a = toasts[0];
  useEffect(() => {
    if (!a) return;
    const t = setTimeout(() => dismissToast(a.id), TOAST_MS);
    return () => clearTimeout(t);
  }, [a?.id]);
  if (!a) return null;
  return (
    <div className="ach-toast" role="status" key={a.id}>
      <span className="ach-icon" aria-hidden="true">{a.icon}</span>
      <div>
        <b>Succès débloqué : {a.title}</b>
        {a.reward && <small>{rewardLabel(a)}</small>}
      </div>
      {a.reward && (
        <Button type="button" onClick={() => (equip(a.reward!), dismissToast(a.id))}>
          Équiper
        </Button>
      )}
      <IconButton type="button" appearance="ghost" className="ach-close" aria-label="Fermer" onClick={() => dismissToast(a.id)}>✕</IconButton>
    </div>
  );
}

export default function Achievements({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { unlocked } = useAchievements();
  const { prefs } = useSparky();
  const modal = useModal(open, onClose);
  const count = ACHIEVEMENTS.filter((a) => a.id in unlocked).length;
  const worn = (a: Achievement) => !!a.reward && (a.reward.slot === 'hat' ? prefs.hat : prefs.glasses) === a.reward.id;

  return (
    <dialog {...modal} className="sparky-dialog ach-dialog" aria-labelledby="ach-title">
      <h2 id="ach-title">Succès</h2>
      <p className="ach-count">{count} sur {ACHIEVEMENTS.length} débloqués</p>
      <ul className="ach-grid">
        {ACHIEVEMENTS.map((a) => {
          const got = a.id in unlocked;
          const hidden = !got && a.secret;
          return (
            <li key={a.id} className={`ach${got ? ' got' : ''}`}>
              <span className="ach-icon" aria-hidden="true">{hidden ? '?' : a.icon}</span>
              <div>
                <b>{hidden ? '???' : a.title}</b>
                <small>{hidden ? 'Secret : à découvrir.' : a.hint}</small>
                {got && a.reward && <small className="ach-reward">{rewardLabel(a)}</small>}
              </div>
              {got && a.reward && (
                <Button type="button" appearance="ghost" disabled={worn(a)} onClick={() => equip(a.reward!)}>
                  {worn(a) ? 'Porté' : 'Équiper'}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="sparky-dialog-actions">
        <Button type="button" onClick={onClose}>Fermer</Button>
      </div>
    </dialog>
  );
}
