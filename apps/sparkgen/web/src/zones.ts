import type { Zone } from './api.ts';

// Taille minimale d'un bouton (en % du cadre) : en dessous, il n'est plus cliquable à la souris.
export const ZONE_MIN_SIZE = 4;

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// Déplace une zone (en % du cadre) sans la faire sortir du cadre.
export function moveZone(zone: Zone, dx: number, dy: number): Zone {
  return { ...zone, x: clamp(zone.x + dx, 0, 100 - zone.w), y: clamp(zone.y + dy, 0, 100 - zone.h) };
}

// Redimensionne une zone par son coin bas-droit, sans sortir du cadre ni passer sous la taille minimale.
export function resizeZone(zone: Zone, dw: number, dh: number): Zone {
  return {
    ...zone,
    w: clamp(zone.w + dw, ZONE_MIN_SIZE, 100 - zone.x),
    h: clamp(zone.h + dh, ZONE_MIN_SIZE, 100 - zone.y),
  };
}

// Emplacements de départ pour des boutons sans zone : empilés au centre, régulièrement espacés.
export function defaultZones(count: number): Zone[] {
  const step = 100 / (count + 1);
  const h = Math.min(12, step * 0.6);
  return Array.from({ length: count }, (_, i) => ({ x: 30, y: step * (i + 1) - h / 2, w: 40, h }));
}
