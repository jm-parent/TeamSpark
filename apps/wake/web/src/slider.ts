// Logique pure du curseur avant/après. La position est un pourcentage de la largeur :
// à gauche du curseur on voit l'image d'origine, à droite la vidéo animée.
export const clampPosition = (value: number): number => Math.min(100, Math.max(0, value));

export function positionFromPointer(clientX: number, rect: { left: number; width: number }): number {
  if (rect.width <= 0) return 50;
  return clampPosition(((clientX - rect.left) / rect.width) * 100);
}

export function stepPosition(current: number, key: string, large: boolean): number | null {
  const step = large ? 10 : 2;
  switch (key) {
    case 'ArrowLeft':
      return clampPosition(current - step);
    case 'ArrowRight':
      return clampPosition(current + step);
    case 'Home':
      return 0;
    case 'End':
      return 100;
    default:
      return null;
  }
}
