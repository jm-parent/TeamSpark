import ThemePicker from '@sparks/ui/ThemePicker';
import { unlock } from './achievementsStore';

export default function Theme() {
  return <ThemePicker onChange={() => unlock('theme')} />;
}
