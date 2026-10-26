import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';
import {
  deleteScene,
  errorMessage,
  insertScene,
  updateScene,
  updateSorties,
  type Position,
  type Scene,
  type SceneChanges,
  type Sortie,
  type Storyboard,
} from '../api.ts';
import {
  addOutputChanges,
  buildTimelineNodes,
  canAddOutput,
  canRemoveOutput,
  defaultTargetId,
  linkSceneChanges,
  linkSortie,
  removeOutputChanges,
  switchTypeChanges,
  type TimelineNode,
} from '../timelineGraph.ts';

// Géométrie des nœuds : les ports et les liens se calculent à partir de ces valeurs (voir styles.css, .tl-*).
const NODE_W = 220;
const HEADER_H = 44;
const ROW_H = 28;
const DRAG_THRESHOLD = 4;
const MENU_OFFSET = 12;

type Gesture =
  | { type: 'move'; id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
  | { type: 'link'; fromId: string; outputKey: string; fromX: number; fromY: number; toX: number; toY: number };

type Menu = { id: string; x: number; y: number };

type MenuItem = { key: string; label: string; disabled?: boolean; danger?: boolean; onSelect: () => void };

const nodeHeight = (n: TimelineNode) => HEADER_H + n.outputs.length * ROW_H;

const outputPoint = (n: TimelineNode, index: number): Position => ({
  x: n.position.x + NODE_W,
  y: n.position.y + HEADER_H + ROW_H * (index + 0.5),
});

const inputPoint = (n: TimelineNode): Position => ({ x: n.position.x, y: n.position.y + HEADER_H / 2 });

const curve = (a: Position, b: Position) => {
  const dx = Math.max(60, Math.abs(b.x - a.x) / 2);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
};

const KIND_LABEL = { classic: 'Scène', interactive: 'Interactive', sortie: 'Fin' } as const;

export function StoryboardTimelineScreen({
  jobId,
  storyboard,
  editable,
  onBack,
  onEditScene,
  onChanged,
}: {
  jobId: string;
  storyboard: Storyboard;
  editable: boolean;
  onBack: () => void;
  onEditScene: (sceneId: string) => void;
  onChanged: () => void;
}) {
  const scenes = storyboard.scenes;
  const sorties = storyboard.sorties ?? [];
  // Positions déplacées pas encore relues depuis le serveur ; vidées dès que le storyboard change.
  const [overrides, setOverrides] = useState<Record<string, Position>>({});
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOverrides({});
    setMenu(null);
  }, [storyboard]);

  const nodes = useMemo(
    () =>
      buildTimelineNodes(storyboard).map((n) => (overrides[n.id] ? { ...n, position: overrides[n.id] } : n)),
    [storyboard, overrides],
  );
  const selected = nodes.find((n) => n.id === selectedId);

  const labelOf = (id: string | null) => {
    if (id === null) return 'non reliée';
    const target = scenes.find((s) => s.id === id) ?? sorties.find((s) => s.id === id);
    return target ? target.titre || target.id : 'cible introuvable';
  };

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
      setOverrides({});
    }
  };

  const toCanvas = (clientX: number, clientY: number): Position => {
    const r = canvasRef.current?.getBoundingClientRect();
    return { x: clientX - (r?.left ?? 0), y: clientY - (r?.top ?? 0) };
  };

  const persistPosition = (id: string, position: Position) =>
    run(() =>
      scenes.some((s) => s.id === id)
        ? updateScene(jobId, id, { position })
        : updateSorties(jobId, sorties.map((s) => (s.id === id ? { ...s, position } : s))),
    );

  const applyLink = (fromId: string, outputKey: string, targetId: string) =>
    run(async () => {
      const scene = scenes.find((s) => s.id === fromId);
      if (scene) {
        const changes = linkSceneChanges(scene, outputKey, targetId);
        if (!changes) throw new Error('Lien impossible sur cette sortie.');
        await updateScene(jobId, scene.id, changes);
        return;
      }
      const next = linkSortie(sorties, fromId, targetId);
      if (!next) throw new Error('Lien impossible sur cette fin.');
      await updateSorties(jobId, next);
    });

  // Le geste se termine sur window : un glisser qui sort du canevas est quand même pris en compte.
  useEffect(() => {
    if (!gesture) return;
    const onMove = (e: PointerEvent) => {
      if (gesture.type === 'move') {
        const dx = e.clientX - gesture.startX;
        const dy = e.clientY - gesture.startY;
        const moved = gesture.moved || Math.hypot(dx, dy) > DRAG_THRESHOLD;
        if (moved) {
          setOverrides((o) => ({
            ...o,
            [gesture.id]: { x: Math.max(0, gesture.origX + dx), y: Math.max(0, gesture.origY + dy) },
          }));
        }
        if (moved !== gesture.moved) setGesture({ ...gesture, moved });
        return;
      }
      const p = toCanvas(e.clientX, e.clientY);
      setGesture({ ...gesture, toX: p.x, toY: p.y });
    };
    const onUp = (e: PointerEvent) => {
      setGesture(null);
      if (gesture.type === 'move') {
        if (!gesture.moved) return;
        void persistPosition(gesture.id, {
          x: Math.max(0, gesture.origX + e.clientX - gesture.startX),
          y: Math.max(0, gesture.origY + e.clientY - gesture.startY),
        });
        return;
      }
      const hit = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('[data-input-node]')
        ?.getAttribute('data-input-node');
      if (hit && hit !== gesture.fromId) void applyLink(gesture.fromId, gesture.outputKey, hit);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    // Le geste est réattaché à chaque changement pour que les actions voient le storyboard courant.
  }, [gesture]);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);

  const pressNode = (e: ReactPointerEvent, n: TimelineNode) => {
    if (e.button !== 0) return;
    setSelectedId(n.id);
    setMenu(null);
    if (!editable) return;
    setGesture({
      type: 'move',
      id: n.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: n.position.x,
      origY: n.position.y,
      moved: false,
    });
  };

  const startLink = (e: ReactPointerEvent, n: TimelineNode, index: number) => {
    if (!editable || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const from = outputPoint(n, index);
    const to = toCanvas(e.clientX, e.clientY);
    setGesture({
      type: 'link',
      fromId: n.id,
      outputKey: n.outputs[index].key,
      fromX: from.x,
      fromY: from.y,
      toX: to.x,
      toY: to.y,
    });
  };

  const openMenu = (e: ReactMouseEvent, n: TimelineNode) => {
    e.preventDefault();
    setSelectedId(n.id);
    if (!editable) return;
    setMenu({ id: n.id, x: n.position.x + NODE_W + MENU_OFFSET, y: n.position.y });
  };

  const applySceneChanges = (scene: Scene, changes: SceneChanges | null) => {
    setMenu(null);
    if (!changes) {
      setError('Action impossible : pas de cible disponible ou limite de sorties atteinte.');
      return;
    }
    void run(() => updateScene(jobId, scene.id, changes));
  };

  const removeNode = (n: TimelineNode) => {
    setMenu(null);
    if (n.kind === 'scene') {
      if (!window.confirm('Supprimer cette scène ?')) return;
      void run(() => deleteScene(jobId, n.id)).then(() => setSelectedId((id) => (id === n.id ? null : id)));
      return;
    }
    if (!window.confirm('Supprimer cette fin ?')) return;
    void run(() => updateSorties(jobId, sorties.filter((s) => s.id !== n.id)));
  };

  const menuItems = (n: TimelineNode): MenuItem[] => {
    if (n.kind === 'sortie') {
      return [{ key: 'delete', label: 'Supprimer la fin', danger: true, onSelect: () => removeNode(n) }];
    }
    const scene = n.scene;
    const target = defaultTargetId(scenes, scene.id);
    const items: MenuItem[] = [
      { key: 'edit', label: 'Éditer la scène', onSelect: () => { setMenu(null); onEditScene(scene.id); } },
      {
        key: 'type',
        label: n.interactive ? 'Passer en scène classique' : 'Passer en scène interactive',
        onSelect: () => applySceneChanges(scene, switchTypeChanges(scene, !n.interactive, target)),
      },
    ];
    if (n.interactive) {
      items.push({
        key: 'add',
        label: 'Ajouter une sortie',
        disabled: !canAddOutput(scene),
        onSelect: () => applySceneChanges(scene, addOutputChanges(scene, target)),
      });
      n.outputs.forEach((o, i) =>
        items.push({
          key: `remove-${i}`,
          label: `Retirer « ${o.label} »`,
          disabled: !canRemoveOutput(scene),
          onSelect: () => applySceneChanges(scene, removeOutputChanges(scene, i)),
        }),
      );
    }
    items.push({ key: 'delete', label: 'Supprimer la scène', danger: true, onSelect: () => removeNode(n) });
    return items;
  };

  const addEmptyScene = () => run(() => insertScene(jobId, scenes.length));

  const width = Math.max(900, ...nodes.map((n) => n.position.x + NODE_W + 240));
  const height = Math.max(600, ...nodes.map((n) => n.position.y + nodeHeight(n) + 200));

  const links = nodes.flatMap((n) =>
    n.outputs.flatMap((o, i) => {
      if (o.target === null) return [];
      const to = nodes.find((t) => t.id === o.target);
      if (!to) return [];
      const kind = n.kind === 'scene' && n.interactive ? 'tl-link-interactive' : 'tl-link-classic';
      return [{ key: `${n.id}-${o.key}`, d: curve(outputPoint(n, i), inputPoint(to)), cls: kind }];
    }),
  );

  const ghost =
    gesture?.type === 'link'
      ? curve({ x: gesture.fromX, y: gesture.fromY }, { x: gesture.toX, y: gesture.toY })
      : null;

  const openMenuNode = menu ? nodes.find((n) => n.id === menu.id) : undefined;

  return (
    <section className="panel tl-screen">
      <div className="tl-toolbar">
        <button type="button" className="secondary" onClick={onBack}>
          ← Retour au storyboard
        </button>
        <h2 className="tl-title">Timeline</h2>
        <div className="tl-legend" aria-label="Légende">
          <span><i className="tl-swatch tl-swatch-classic" /> Scène</span>
          <span><i className="tl-swatch tl-swatch-interactive" /> Interactive</span>
          <span><i className="tl-swatch tl-swatch-sortie" /> Fin</span>
        </div>
        {editable && (
          <button type="button" onClick={() => void addEmptyScene()} disabled={scenes.length >= 12}>
            <i className="fa-solid fa-plus" aria-hidden="true" /> Ajouter une scène vide
          </button>
        )}
      </div>
      {!editable && <p className="muted small">Lecture seule : la génération est en cours ou le storyboard est figé.</p>}
      {error && <p className="alert" role="alert">{error}</p>}

      <div className="tl-body">
        <div className="tl-viewport" onPointerDown={() => setMenu(null)}>
          <div className="tl-canvas" ref={canvasRef} style={{ width, height }}>
            <svg className="tl-links" width={width} height={height} aria-hidden="true">
              {links.map((l) => (
                <path key={l.key} d={l.d} className={l.cls} />
              ))}
              {ghost && <path d={ghost} className="tl-link-ghost" />}
            </svg>

            {nodes.map((n) => {
              const variant = n.kind === 'sortie' ? 'tl-sortie' : n.interactive ? 'tl-interactive' : 'tl-classic';
              const cls = ['tl-node', variant, selectedId === n.id && 'tl-selected'].filter(Boolean).join(' ');
              const title = n.kind === 'scene' ? n.scene.titre : n.sortie.titre;
              const kind = n.kind === 'sortie' ? KIND_LABEL.sortie : n.interactive ? KIND_LABEL.interactive : KIND_LABEL.classic;
              return (
                <div
                  key={n.id}
                  className={cls}
                  style={{ left: n.position.x, top: n.position.y, width: NODE_W, height: nodeHeight(n) }}
                  onPointerDown={(e) => pressNode(e, n)}
                  onDoubleClick={() => n.kind === 'scene' && onEditScene(n.id)}
                  onContextMenu={(e) => openMenu(e, n)}
                  data-node-id={n.id}
                >
                  <span className="tl-port tl-port-in" data-input-node={n.id} aria-hidden="true" />
                  <div className="tl-node-head">
                    <span className="tl-node-kind">{kind}</span>
                    <span className="tl-node-title">{title}</span>
                  </div>
                  {n.outputs.map((o, i) => (
                    <div key={o.key} className="tl-row">
                      <span className="tl-row-label">{o.label}</span>
                      <span
                        className="tl-port tl-port-out"
                        data-output-node={n.id}
                        data-output-key={o.key}
                        aria-label={`Sortie ${o.label}`}
                        onPointerDown={(e) => startLink(e, n, i)}
                      />
                    </div>
                  ))}
                </div>
              );
            })}

            {menu && openMenuNode && (
              <div
                className="tl-menu"
                role="menu"
                style={{ left: menu.x, top: menu.y }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {menuItems(openMenuNode).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="menuitem"
                    className={`tl-menu-item${item.danger ? ' danger' : ''}`}
                    disabled={item.disabled}
                    onClick={item.onSelect}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <aside className="tl-panel" aria-label="Détails de la sélection">
          {selected ? (
            <>
              <span className="tl-node-kind">
                {selected.kind === 'sortie' ? KIND_LABEL.sortie : selected.interactive ? KIND_LABEL.interactive : KIND_LABEL.classic}
              </span>
              <h3 className="tl-panel-title">{selected.kind === 'scene' ? selected.scene.titre : selected.sortie.titre}</h3>
              {selected.kind === 'scene' && (
                <>
                  <p className="muted small">Durée : {selected.scene.duree} sec</p>
                  <p className="small">{selected.scene.description}</p>
                </>
              )}
              <h4 className="tl-panel-sub">Sorties</h4>
              <ul className="tl-panel-outputs">
                {selected.outputs.map((o) => (
                  <li key={o.key}>
                    <span>{o.label}</span> → <span>{labelOf(o.target)}</span>
                  </li>
                ))}
              </ul>
              {selected.kind === 'scene' && (
                <button type="button" onClick={() => onEditScene(selected.id)}>
                  Éditer la scène
                </button>
              )}
            </>
          ) : (
            <p className="muted small">Sélectionnez une scène ou une fin pour voir ses liens. Double-cliquez une scène pour l’éditer.</p>
          )}
        </aside>
      </div>
    </section>
  );
}
