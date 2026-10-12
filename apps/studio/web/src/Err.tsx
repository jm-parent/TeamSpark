import { useEffect } from 'react';
import { sparkySay, sparkyDismiss, useSparky } from './sparkyStore';

// Erreur dite par Sparky ; sans Sparky (masqué dans les réglages), elle reste affichée dans la page.
export default function Err({ text }: { text?: string }) {
  const { prefs } = useSparky();
  const spoken = !!text && prefs.visible;
  useEffect(() => {
    if (!spoken) return;
    const id = sparkySay(text!, 'error');
    return () => sparkyDismiss(id);
  }, [spoken, text]);
  return text && !spoken ? <p className="error" role="alert">{text}</p> : null;
}
