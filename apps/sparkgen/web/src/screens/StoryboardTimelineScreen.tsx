import { useEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { ScenePreview } from '../components/ScenePreview.tsx';
import { SceneDetails } from '../components/SceneDetails.tsx';
import { confirmSceneSwitch } from '../sceneNavigation.ts';
import {
  deleteScene,
  errorMessage,
  insertScene,
  reorderScenes,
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
  linkSceneChanges,
  linkSortie,
  removeOutputChanges,
  switchTypeChanges,
  type TimelineNode,
} from '../timelineGraph.ts';

// Géométrie des nœuds : les ports et les liens se calculent à partir de ces valeurs (voir styles.css, .tl-*).
export const NODE_W = 220;
const HEADER_H = 44;
// Ligne « Durée », scènes seulement.
export const META_H = 24;
const ROW_H = 28;
export const PORT_SIZE = 12;
// Bandeau repliable de la miniature, puis la vignette et son espace sous elle.
const THUMB_TOGGLE_H = 28;
const THUMB_H = 124;
const THUMB_PAD_B = 10;
const DRAG_THRESHOLD = 4;
const MENU_OFFSET = 12;

type Gesture =
  | { type: 'move'; id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
  | { type: 'link'; fromId: string; outputKey: string; fromX: number; fromY: number; toX: number; toY: number };

type Menu = { id: string; x: number; y: number };

// Clic droit sur un lien : retrait du lien (sortie d'un nœud vers sa cible).
type LinkMenu = { fromId: string; outputKey: string; x: number; y: number };

type MenuItem = { key: string; label: string; disabled?: boolean; danger?: boolean; onSelect: () => void };

const thumbHeight = (collapsed: boolean) =>
  THUMB_TOGGLE_H + (collapsed ? 0 : THUMB_H + THUMB_PAD_B);

// Les sorties viennent après la miniature : « Durée » et « Miniature » restent collés.
const outputsTop = (n: TimelineNode, previews: boolean, collapsed: boolean) =>
  HEADER_H + (n.kind === 'scene' ? META_H + (previews ? thumbHeight(collapsed) : 0) : 0);

export const nodeHeight = (n: TimelineNode, previews: boolean, collapsed: boolean) =>
  outputsTop(n, previews, collapsed) + n.outputs.length * ROW_H;

// Points de sortie répartis à équidistance sur toute la hauteur du bord droit, en haut et en bas.
export const outputY = (n: TimelineNode, index: number, previews: boolean, collapsed: boolean) =>
  (nodeHeight(n, previews, collapsed) * (index + 1)) / (n.outputs.length + 1);

export const outputPoint = (n: TimelineNode, index: number, previews: boolean, collapsed: boolean): Position => ({
  x: n.position.x + NODE_W,
  y: n.position.y + outputY(n, index, previews, collapsed),
});

export const inputPoint = (n: TimelineNode): Position => ({ x: n.position.x, y: n.position.y + HEADER_H / 2 });

export const curve = (a: Position, b: Position) => {
  const dx = Math.max(60, Math.abs(b.x - a.x) / 2);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
};

export const KIND_LABEL = { classic: 'Scène', interactive: 'Interaction', sortie: 'Fin' } as const;

export function StoryboardTimelineScreen({
  jobId,
  storyboard,
  editable,
  linkable,
  generating,
  statusSlot,
  videoSlot,
  onBack,
  onEditScene,
  onGenerate,
  onChanged,
}: {
  jobId: string;
  storyboard: Storyboard;
  // Ajout, suppression, génération et ordre : seulement hors génération.
  editable: boolean;
  // Liens, types et position : déjà autorisés pendant la génération (le serveur ne bloque que le texte).
  linkable: boolean;
  generating: boolean;
  statusSlot?: ReactNode;
  videoSlot?: ReactNode;
  onBack: () => void;
  onEditScene: (sceneId: string) => void;
  onGenerate: (sceneId: string) => void;
  onChanged: () => void;
}) {
  const scenes = storyboard.scenes;
  const sorties = storyboard.sorties ?? [];
  // Positions déplacées pas encore relues depuis le serveur ; vidées dès que le storyboard change.
  const [overrides, setOverrides] = useState<Record<string, Position>>({});
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Modifications non enregistrées du formulaire de la scène sélectionnée.
  const [sceneDirty, setSceneDirty] = useState(false);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [linkMenu, setLinkMenu] = useState<LinkMenu | null>(null);
  // Bouton à deux positions : maquettes affichées dans les nœuds, ou masquées (nœuds plus compacts).
  const [previews, setPreviews] = useState(true);
  // Miniatures repliées, par nœud (le bandeau reste visible).
  const [collapsedThumbs, setCollapsedThumbs] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  // Le polling de génération renvoie un storyboard neuf toutes les secondes : le menu ne se ferme que si sa cible disparaît.
  useEffect(() => {
    setOverrides({});
    const ids = new Set([...(storyboard.scenes ?? []), ...(storyboard.sorties ?? [])].map((s) => s.id));
    setMenu((m) => (m && ids.has(m.id) ? m : null));
    setLinkMenu((l) => (l && ids.has(l.fromId) ? l : null));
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
      // Relâcher sur n'importe quelle partie de la carte suffit ; le point d'entrée n'est plus à viser.
      const hit = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('[data-node-id]')
        ?.getAttribute('data-node-id');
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
    if (!menu && !linkMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenu(null);
      setLinkMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu, linkMenu]);

  // Change la sélection ; une scène aux modifications non enregistrées demande confirmation avant d'être quittée.
  const select = (id: string): boolean => {
    if (id !== selectedId && !confirmSceneSwitch(sceneDirty, () => window.confirm('Des modifications ne sont pas enregistrées. Quitter cette scène ?'))) return false;
    setSceneDirty(false);
    setSelectedId(id);
    return true;
  };

  const pressNode = (e: ReactPointerEvent, n: TimelineNode) => {
    if (e.button !== 0) return;
    if (!select(n.id)) return;
    setMenu(null);
    setLinkMenu(null);
    if (!linkable) return;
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
    if (!linkable || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const from = outputPoint(n, index, previews, collapsedThumbs.has(n.id));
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
    if (!select(n.id)) return;
    setLinkMenu(null);
    setMenu({ id: n.id, x: n.position.x + NODE_W + MENU_OFFSET, y: n.position.y });
  };

  const openLinkMenu = (e: ReactMouseEvent, fromId: string, outputKey: string) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu(null);
    const p = toCanvas(e.clientX, e.clientY);
    setLinkMenu({ fromId, outputKey, x: p.x, y: p.y });
  };

  const removeLink = (link: LinkMenu) => {
    setLinkMenu(null);
    const scene = scenes.find((s) => s.id === link.fromId);
    if (!scene) return;
    const changes = linkSceneChanges(scene, link.outputKey, null);
    if (!changes) {
      setError('Lien impossible à retirer sur cette sortie.');
      return;
    }
    void run(() => updateScene(jobId, scene.id, changes));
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

  const moveScene = (sceneId: string, delta: number) => {
    setMenu(null);
    const ids = scenes.map((s) => s.id);
    const i = ids.indexOf(sceneId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void run(() => reorderScenes(jobId, ids));
  };

  // Flèches haut / bas : déplacement d'une scène sélectionnée sans glisser (alternative au pointeur).
  useEffect(() => {
    if (!selectedId || !linkable || !scenes.some((s) => s.id === selectedId)) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      moveScene(selectedId, e.key === 'ArrowUp' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // moveScene dépend du storyboard courant, relu à chaque changement.
  }, [selectedId, linkable, scenes]);

  const menuItems = (n: TimelineNode): MenuItem[] => {
    if (n.kind === 'sortie') {
      return [{ key: 'delete', label: 'Supprimer la fin', danger: true, disabled: !linkable, onSelect: () => removeNode(n) }];
    }
    const scene = n.scene;
    const index = scenes.findIndex((s) => s.id === scene.id);
    const items: MenuItem[] = [
      { key: 'edit', label: 'Éditer la scène', onSelect: () => { setMenu(null); onEditScene(scene.id); } },
      {
        key: 'generate',
        label: scene.html ? 'Régénérer la maquette' : 'Générer la maquette',
        disabled: !editable,
        onSelect: () => { setMenu(null); onGenerate(scene.id); },
      },
      {
        key: 'type',
        label: n.interactive ? 'Passer en scène classique' : 'Passer en scène interactive',
        disabled: !linkable,
        onSelect: () => applySceneChanges(scene, switchTypeChanges(scene, !n.interactive)),
      },
    ];
    if (n.interactive) {
      items.push({
        key: 'add',
        label: 'Ajouter une sortie',
        disabled: !linkable || !canAddOutput(scene),
        onSelect: () => applySceneChanges(scene, addOutputChanges(scene)),
      });
      n.outputs.forEach((o, i) =>
        items.push({
          key: `remove-${i}`,
          label: `Retirer « ${o.label} »`,
          disabled: !linkable || !canRemoveOutput(scene),
          onSelect: () => applySceneChanges(scene, removeOutputChanges(scene, i)),
        }),
      );
    }
    items.push(
      { key: 'up', label: 'Monter dans l’ordre', disabled: !linkable || index <= 0, onSelect: () => moveScene(scene.id, -1) },
      { key: 'down', label: 'Descendre dans l’ordre', disabled: !linkable || index >= scenes.length - 1, onSelect: () => moveScene(scene.id, 1) },
      { key: 'delete', label: 'Supprimer la scène', danger: true, disabled: !linkable, onSelect: () => removeNode(n) },
    );
    return items;
  };

  const addEmptyScene = () => run(() => insertScene(jobId, scenes.length));

  const width = Math.max(900, ...nodes.map((n) => n.position.x + NODE_W + 240));
  const height = Math.max(600, ...nodes.map((n) => n.position.y + nodeHeight(n, previews, collapsedThumbs.has(n.id)) + 200));

  const links = nodes.flatMap((n) =>
    n.outputs.flatMap((o, i) => {
      if (o.target === null) return [];
      const to = nodes.find((t) => t.id === o.target);
      if (!to) return [];
      const kind = n.kind === 'scene' && n.interactive ? 'tl-link-interactive' : 'tl-link-classic';
      return [{ key: `${n.id}-${o.key}`, d: curve(outputPoint(n, i, previews, collapsedThumbs.has(n.id)), inputPoint(to)), cls: kind, fromId: n.id, outputKey: o.key }];
    }),
  );

  const ghost =
    gesture?.type === 'link'
      ? curve({ x: gesture.fromX, y: gesture.fromY }, { x: gesture.toX, y: gesture.toY })
      : null;

  const openMenuNode = menu ? nodes.find((n) => n.id === menu.id) : undefined;

  // Le worker génère les maquettes dans l'ordre : la première sans html est celle en cours.
  const firstMissingId = scenes.find((s) => !s.html)?.id;
  const thumbStatus = (sceneId: string) => {
    if (!generating) return 'Pas de maquette : clic droit › Générer la maquette';
    return sceneId === firstMissingId ? 'Génération en cours…' : 'En attente de génération';
  };

  return (
    <section className="panel tl-screen">
      <div className="tl-toolbar">
        <button type="button" className="secondary" onClick={onBack}>
          Vue liste des scènes
        </button>
        <h2 className="tl-title">Timeline</h2>
        <div className="tl-legend" aria-label="Légende">
          <span><i className="tl-swatch tl-swatch-classic" /> Scène</span>
          <span><i className="tl-swatch tl-swatch-interactive" /> Interaction</span>
          <span><i className="tl-swatch tl-swatch-sortie" /> Fin</span>
        </div>
        <button
          type="button"
          className="secondary"
          aria-pressed={previews}
          onClick={() => setPreviews((v) => !v)}
        >
          <i className={`fa-solid ${previews ? 'fa-eye' : 'fa-eye-slash'}`} aria-hidden="true" />{' '}
          {previews ? 'Maquettes affichées' : 'Maquettes masquées'}
        </button>
        {linkable && (
          <button type="button" onClick={() => void addEmptyScene()} disabled={scenes.length >= 12}>
            <i className="fa-solid fa-plus" aria-hidden="true" /> Ajouter une scène vide
          </button>
        )}
        {statusSlot}
        {videoSlot}
      </div>
      {generating && <p className="muted small">Génération des maquettes en cours : vous pouvez modifier, ajouter et supprimer les scènes dès maintenant.</p>}
      {!linkable && <p className="muted small">Lecture seule : le storyboard est figé.</p>}
      {error && <p className="alert" role="alert">{error}</p>}

      <div className="tl-body">
        <div
          className="tl-viewport"
          onPointerDown={() => {
            setMenu(null);
            setLinkMenu(null);
          }}
        >
          <div className="tl-canvas" ref={canvasRef} style={{ width, height }}>
            <svg className="tl-links" width={width} height={height} aria-hidden="true">
              {links.map((l) => (
                <g key={l.key}>
                  <path d={l.d} className={l.cls} />
                  {/* Zone de clic plus large que le trait, pour viser le lien au clic droit. */}
                  <path
                    d={l.d}
                    className="tl-link-hit"
                    onContextMenu={(e) => openLinkMenu(e, l.fromId, l.outputKey)}
                  />
                </g>
              ))}
              {ghost && <path d={ghost} className="tl-link-ghost" />}
            </svg>

            {nodes.map((n) => {
              const variant = n.kind === 'sortie' ? 'tl-sortie' : !n.scene.html ? 'tl-empty' : n.interactive ? 'tl-interactive' : 'tl-classic';
              const cls = ['tl-node', variant, selectedId === n.id && 'tl-selected'].filter(Boolean).join(' ');
              const title = n.kind === 'scene' ? n.scene.titre : n.sortie.titre;
              const kind = n.kind === 'sortie' ? KIND_LABEL.sortie : n.interactive ? KIND_LABEL.interactive : KIND_LABEL.classic;
              return (
                <div
                  key={n.id}
                  className={cls}
                  style={{ left: n.position.x, top: n.position.y, width: NODE_W, height: nodeHeight(n, previews, collapsedThumbs.has(n.id)) }}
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
                  {n.kind === 'scene' && <div className="tl-node-meta">Durée : {n.scene.duree} sec</div>}
                  {n.kind === 'scene' && previews && (
                    <div className="tl-thumb-section">
                      <button
                        type="button"
                        className="tl-thumb-toggle"
                        aria-expanded={!collapsedThumbs.has(n.id)}
                        onPointerDown={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => e.stopPropagation()}
                        onClick={() =>
                          setCollapsedThumbs((prev) => {
                            const next = new Set(prev);
                            if (next.has(n.id)) next.delete(n.id);
                            else next.add(n.id);
                            return next;
                          })
                        }
                      >
                        {collapsedThumbs.has(n.id) ? '▸' : '▾'} Miniature
                      </button>
                      {!collapsedThumbs.has(n.id) && (
                        <div className="tl-thumb">
                          {n.scene.html ? (
                            <ScenePreview html={n.scene.html} title={n.scene.titre} />
                          ) : (
                            <span className="tl-thumb-empty small">{thumbStatus(n.scene.id)}</span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {n.outputs.map((o) => (
                    <div key={o.key} className="tl-row">
                      <span className="tl-choice-text" title={`${o.label} → ${labelOf(o.target)}`}>
                        <strong>{o.label}</strong> → {labelOf(o.target)}
                      </span>
                    </div>
                  ))}
                  {n.outputs.map((o, i) => (
                    <span
                      key={`port-${o.key}`}
                      className="tl-port tl-port-out"
                      style={{ top: outputY(n, i, previews, collapsedThumbs.has(n.id)) - PORT_SIZE / 2 }}
                      data-output-node={n.id}
                      data-output-key={o.key}
                      aria-label={`Sortie ${o.label}`}
                      title={`Glisser pour relier « ${o.label} » à une scène`}
                      onPointerDown={(e) => startLink(e, n, i)}
                    />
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

            {linkMenu && (
              <div
                className="tl-menu"
                role="menu"
                style={{ left: linkMenu.x, top: linkMenu.y }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  role="menuitem"
                  className="tl-menu-item danger"
                  disabled={!linkable}
                  onClick={() => removeLink(linkMenu)}
                >
                  Retirer le lien
                </button>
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
                <SceneDetails
                  key={selected.scene.id}
                  jobId={jobId}
                  scene={selected.scene}
                  scenes={scenes}
                  sorties={sorties}
                  theme={storyboard.theme}
                  finished={!generating}
                  editable={linkable}
                  onChanged={onChanged}
                  onDirtyChange={setSceneDirty}
                />
              )}
              <h4 className="tl-panel-sub">Sorties</h4>
              <ul className="tl-panel-outputs">
                {selected.outputs.map((o) => (
                  <li key={o.key}>
                    <span>{o.label}</span> → <span>{labelOf(o.target)}</span>
                  </li>
                ))}
              </ul>
              <h4 className="tl-panel-sub">Actions</h4>
              <div className="tl-panel-actions">
                {menuItems(selected).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`tl-menu-item${item.danger ? ' danger' : ''}`}
                    disabled={item.disabled}
                    onClick={item.onSelect}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="muted small">Sélectionnez une scène ou une fin pour voir ses liens. Double-cliquez une scène pour l’éditer.</p>
          )}
        </aside>
      </div>
    </section>
  );
}
