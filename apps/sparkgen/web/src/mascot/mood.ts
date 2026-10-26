import type { CircleFriendState } from './CircleFriendAvatar.tsx';

// Ce que l'app vit à un instant donné ; la mascotte traduit chaque signal en état et en bulle.
export type MascotSignal = 'idle' | 'ai' | 'working' | 'done' | 'error' | 'cancelled';

export type Mood = { state: CircleFriendState; message: string | null };

const MOODS: Record<MascotSignal, Mood> = {
  idle: { state: 'idle', message: null },
  ai: { state: 'thinking', message: 'Je réfléchis à votre vidéo…' },
  working: { state: 'working', message: 'Je prépare les maquettes…' },
  done: { state: 'celebrate', message: 'C’est prêt !' },
  error: { state: 'alerting', message: 'Oups, ça a échoué. Regardons ça ensemble.' },
  cancelled: { state: 'bored', message: 'Génération annulée.' },
};

export function moodFor(signal: MascotSignal): Mood {
  return MOODS[signal];
}
