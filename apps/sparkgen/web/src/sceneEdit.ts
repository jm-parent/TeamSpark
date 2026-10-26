export function isSceneDirty(
  saved: { description: string; duree: number; palette?: string[] },
  draft: { description: string; duree: number; palette: string[] },
): boolean {
  const savedPalette = saved.palette ?? [];
  return (
    draft.description.trim() !== saved.description ||
    draft.duree !== saved.duree ||
    draft.palette.length !== savedPalette.length ||
    draft.palette.some((c, i) => c !== savedPalette[i])
  );
}

// Explique pourquoi « Régénérer » est indisponible ; null quand l’action est possible.
export function regenerateBlockReason(dirty: boolean, finished: boolean): string | null {
  if (!finished) return 'Disponible une fois la génération terminée.';
  if (dirty) return 'Appliquez d’abord vos modifications.';
  return null;
}

// Décrit l’état d’enregistrement d’une scène ; null quand il n’y a rien à signaler.
export function saveStatusLabel(dirty: boolean, finished: boolean): string | null {
  if (!finished) return 'Modifications disponibles une fois la génération terminée.';
  if (dirty) return 'Modifications à appliquer : elles seront visibles après la prochaine régénération de la maquette.';
  return null;
}
