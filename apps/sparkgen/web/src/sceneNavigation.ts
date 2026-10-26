// `ask` est injecté pour pouvoir tester sans fenêtre de confirmation.
export function confirmSceneSwitch(dirty: boolean, ask: () => boolean): boolean {
  return !dirty || ask();
}

// Sans boucle : au premier ou au dernier plan, la sélection reste en place.
export function neighbourSceneId(ids: string[], currentId: string, step: -1 | 1): string {
  const i = ids.indexOf(currentId);
  if (i === -1) return currentId;
  return ids[Math.min(ids.length - 1, Math.max(0, i + step))];
}

// `to` est une position d'insertion (0 à n) dans la liste actuelle : la scène se place avant l'élément à cette position.
export function moveSceneId(ids: string[], fromId: string, to: number): string[] {
  const from = ids.indexOf(fromId);
  if (from === -1 || to < 0 || to > ids.length || to === from || to === from + 1) return ids;
  const next = ids.filter((id) => id !== fromId);
  next.splice(to > from ? to - 1 : to, 0, fromId);
  return next;
}
