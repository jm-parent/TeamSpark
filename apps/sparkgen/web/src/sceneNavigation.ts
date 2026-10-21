// Sans boucle : au premier ou au dernier plan, la sélection reste en place.
export function neighbourSceneId(ids: string[], currentId: string, step: -1 | 1): string {
  const i = ids.indexOf(currentId);
  if (i === -1) return currentId;
  return ids[Math.min(ids.length - 1, Math.max(0, i + step))];
}
