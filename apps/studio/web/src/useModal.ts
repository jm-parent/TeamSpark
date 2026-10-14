import { useEffect, useRef, type MouseEvent } from 'react';

// Dialogue modal piloté par `open` ; Échap ou un clic sur le fond le ferme et prévient le parent.
export default function useModal(open: boolean, onClose: () => void) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return {
    ref: dialog,
    onClose,
    onClick: (e: MouseEvent<HTMLDialogElement>) => e.target === dialog.current && onClose(),
  };
}
