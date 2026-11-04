import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Button } from '@sparks/ui/Button';
import { errorMessage, updateScene, type Choix, type Scene, type Zone } from '../api.ts';
import { useNotify } from '../notify.tsx';
import { defaultZones, moveZone, resizeZone } from '../zones.ts';

type Gesture = {
  index: number;
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  start: Zone;
  width: number;
  height: number;
};

// Précision de 0,1 % : la valeur enregistrée reste lisible et stable.
const round = (n: number) => Math.round(n * 10) / 10;
const roundZone = (z: Zone): Zone => ({ x: round(z.x), y: round(z.y), w: round(z.w), h: round(z.h) });
const sameZone = (a: Zone | undefined, b: Zone) =>
  !!a && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

// Un bouton sans zone part d'un emplacement par défaut, à déplacer.
function draftZones(choix: Choix[]): Zone[] {
  const fallback = defaultZones(choix.length);
  return choix.map((c, i) => roundZone(c.zone ?? fallback[i]));
}

// Placement manuel des boutons d'une scène interactive, par-dessus l'aperçu 16:9.
export function ButtonZoneEditor({
  jobId,
  scene,
  editable,
  onChanged,
}: {
  jobId: string;
  scene: Scene;
  editable: boolean;
  onChanged: () => void;
}) {
  const choix = scene.choix ?? [];
  const [zones, setZones] = useState<Zone[]>(() => draftZones(choix));
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [saving, setSaving] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const notify = useNotify();

  // Les zones enregistrées changent après une détection ou un enregistrement : le brouillon repart de là.
  const savedKey = JSON.stringify(choix.map((c) => c.zone ?? null));
  useEffect(() => {
    setZones(draftZones(choix));
  }, [savedKey]);

  const dirty = choix.some((c, i) => !sameZone(c.zone, zones[i]));

  const begin = (index: number, mode: 'move' | 'resize') => (e: ReactPointerEvent<HTMLElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!editable || saving || !rect) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setGesture({
      index,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      start: zones[index],
      width: rect.width,
      height: rect.height,
    });
  };

  // Le geste part de la zone de départ, pas de la précédente : pas d'erreur d'arrondi qui s'accumule.
  const track = (e: ReactPointerEvent<HTMLElement>) => {
    if (!gesture) return;
    const dx = ((e.clientX - gesture.startX) / gesture.width) * 100;
    const dy = ((e.clientY - gesture.startY) / gesture.height) * 100;
    const next = gesture.mode === 'move' ? moveZone(gesture.start, dx, dy) : resizeZone(gesture.start, dx, dy);
    setZones((prev) => prev.map((z, i) => (i === gesture.index ? next : z)));
  };

  const endGesture = () => setGesture(null);

  const save = async () => {
    setSaving(true);
    try {
      const next: Choix[] = choix.map((c, i) => ({ libelle: c.libelle, cible: c.cible, zone: roundZone(zones[i]) }));
      await updateScene(jobId, scene.id, { choix: next });
      onChanged();
    } catch (e) {
      notify('error', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        ref={stageRef}
        className="zone-stage"
        onPointerMove={track}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
      >
        {choix.map((c, i) => (
          <div
            key={i}
            className="zone-box"
            role="group"
            aria-label={`Bouton ${c.libelle}`}
            style={{
              left: `${zones[i].x}%`,
              top: `${zones[i].y}%`,
              width: `${zones[i].w}%`,
              height: `${zones[i].h}%`,
            }}
            onPointerDown={begin(i, 'move')}
          >
            <span className="zone-label">{c.libelle}</span>
            <span className="zone-handle" aria-hidden="true" onPointerDown={begin(i, 'resize')} />
          </div>
        ))}
      </div>

      <div className="zone-toolbar">
        <span className="muted small">Glissez les boutons, poignée pour redimensionner</span>
        <Button appearance="secondary" disabled={!dirty || saving || !editable} onClick={() => setZones(draftZones(choix))}>
          Annuler
        </Button>
        <Button appearance="primary" disabled={!dirty || saving || !editable} onClick={save}>
          {saving ? 'Enregistrement…' : 'Enregistrer les boutons'}
        </Button>
      </div>
    </>
  );
}
