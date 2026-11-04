import { useEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { CanvasZoomControls } from '../components/CanvasZoomControls.tsx';
import { ButtonZoneEditor } from '../components/ButtonZoneEditor.tsx';
import { ScenePreview } from '../components/ScenePreview.tsx';
import { MatrixRain } from '../components/MatrixRain.tsx';
import { useCanvasView } from '../useCanvasView.ts';
import { SceneDetails } from '../components/SceneDetails.tsx';
import { ThemeDialog } from '../components/ThemeDialog.tsx';
import { Button } from '@sparks/ui/Button';
import { ConfirmationDialog } from '@sparks/ui/ConfirmationDialog';
import { neighbourSceneId } from '../sceneNavigation.ts';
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
  type Storyboard,
} from '../api.ts';
import { useNotify } from '../notify.tsx';
import {
  addOutputChanges,
  buildTimelineNodes,
  canAddOutput,
  canRemoveOutput,
  isFinNode,
  linkSceneChanges,
  linkSortie,
  removeOutputChanges,
  scenesSansEntree,
  switchTypeChanges,
  videoIssues,
  type TimelineNode,
} from '../timelineGraph.ts';

// Géométrie des nœuds : les ports et les liens se calculent à partir de ces valeurs (voir styles.css, .tl-*).
export const NODE_W = 220;
// Durée du zoom de la carte avant l'affichage de l'aperçu (doit correspondre à styles.css).
const OPEN_ZOOM_MS = 260;
const HEADER_H = 44;
// Ligne « Durée », scènes seulement.
export const META_H = 24;
const ROW_H = 28;
// Même espace en bas qu'en haut de la carte (padding de .tl-node-head).
const NODE_PAD_B = 6;
export const PORT_SIZE = 12;
const EXIT_PORT_SIZE = 18;
// Bandeau repliable de la miniature, puis la vignette et son espace sous elle.
const THUMB_TOGGLE_H = 28;
const THUMB_H = 124;
const THUMB_PAD_B = 10;
const DRAG_THRESHOLD = 4;
const MENU_OFFSET = 12;
// Doit rester égal à MOCKUP_CONCURRENCY côté serveur (server/worker.mjs).
const MOCKUP_PARALLEL = 4;

type Gesture =
  | { type: 'move'; id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean }
  | { type: 'link'; fromId: string; outputKey: string; fromX: number; fromY: number; toX: number; toY: number };

type Menu = { id: string; x: number; y: number };

// Clic droit sur un lien : retrait du lien (sortie d'un nœud vers sa cible).
type LinkMenu = { fromId: string; outputKey: string; x: number; y: number };

type MenuItem = { key: string; label: string; disabled?: boolean; danger?: boolean; onSelect: () => void };
type Confirmation = { title: string; description?: string; confirmLabel: string; cancelLabel: string; onConfirm: () => void };

const thumbHeight = (collapsed: boolean) =>
  THUMB_TOGGLE_H + (collapsed ? 0 : THUMB_H + THUMB_PAD_B);

// Une fin n'a pas de ligne « Durée » ni de ligne de sortie, seulement son port.
const outputsTop = (n: TimelineNode, previews: boolean, collapsed: boolean) =>
  HEADER_H + (n.kind === 'scene' && !isFinNode(n) ? META_H : 0) + (n.kind === 'scene' && previews ? thumbHeight(collapsed) : 0);

// Une scène classique n'affiche pas ses lignes de sortie : son port reste, sans texte « Suivant ».
const showsOutputRows = (n: TimelineNode) => !isFinNode(n) && (n.kind !== 'scene' || n.interactive);

export const nodeHeight = (n: TimelineNode, previews: boolean, collapsed: boolean) =>
  outputsTop(n, previews, collapsed) + (showsOutputRows(n) ? n.outputs.length * ROW_H : 0) + NODE_PAD_B;

// Points de sortie répartis à équidistance sur toute la hauteur du bord droit, en haut et en bas.
export const outputY = (n: TimelineNode, index: number, previews: boolean, collapsed: boolean) =>
  (nodeHeight(n, previews, collapsed) * (index + 1)) / (n.outputs.length + 1);

export const outputPoint = (n: TimelineNode, index: number, previews: boolean, collapsed: boolean): Position => ({
  x: n.position.x + NODE_W,
  y: n.position.y + outputY(n, index, previews, collapsed),
});

export const inputPoint = (n: TimelineNode): Position => ({ x: n.position.x, y: n.position.y + HEADER_H / 2 });

// Deux points de contrôle horizontaux : le lien part vers la droite et arrive par la gauche.
const controlPoints = (a: Position, b: Position): [Position, Position] => {
  const dx = Math.max(60, Math.abs(b.x - a.x) / 2);
  return [{ x: a.x + dx, y: a.y }, { x: b.x - dx, y: b.y }];
};

export const curve = (a: Position, b: Position) => {
  const [c1, c2] = controlPoints(a, b);
  return `M ${a.x} ${a.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${b.x} ${b.y}`;
};

export const KIND_LABEL = { classic: 'Scène', interactive: 'Interaction', sortie: 'Fin' } as const;

// Actions principales du panneau, en barre d'icônes. Les autres restent en liste.
const PANEL_PRIMARY_KEYS = ['edit', 'type', 'delete'];
const PANEL_ACTION_LABEL: Record<string, string> = { edit: 'Éditer', delete: 'Supprimer' };
const ICON_PROPS = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  focusable: false,
};
const PANEL_ICONS: Record<string, ReactNode> = {
  edit: (
    <svg {...ICON_PROPS}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  ),
  type: (
    <svg {...ICON_PROPS}>
      <path d="M4 4l7.07 16.97 2.51-7.39 7.39-2.51L4 4z" />
    </svg>
  ),
  delete: (
    <svg {...ICON_PROPS}>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
    </svg>
  ),
};

export function StoryboardTimelineScreen({
  jobId,
  storyboard,
  editable,
  linkable,
  generating,
  statusSlot,
  renderPreview,
  onGenerate,
  onChanged,
  video,
  mockups,
}: {
  jobId: string;
  storyboard: Storyboard;
  // Ajout, suppression, génération et ordre : seulement hors génération.
  editable: boolean;
  // Liens, types et position : déjà autorisés pendant la génération (le serveur ne bloque que le texte).
  linkable: boolean;
  generating: boolean;
  statusSlot?: ReactNode;
  // Aperçu vidéo de la scène en édition (fourni par l'écran parent).
  renderPreview: (scene: Scene) => ReactNode;
  onGenerate: (sceneId: string) => void;
  onChanged: () => void;
  // Bouton « Générer la vidéo » (absent tant que le storyboard n'est pas terminé).
  video?: { frozen: boolean; onVideo: () => void };
  // Premières maquettes : proposées une fois le design validé, tant qu'aucune maquette n'existe.
  mockups?: { onStart: () => void };
}) {
  const scenes = storyboard.scenes;
  const sorties = storyboard.sorties ?? [];
  const issues = videoIssues(storyboard);
  const videoReady = issues.length === 0;
  const sansEntree = new Set(scenesSansEntree(storyboard));
  // Positions déplacées pas encore relues depuis le serveur ; vidées dès que le storyboard change.
  const [overrides, setOverrides] = useState<Record<string, Position>>({});
  const [gesture, setGesture] = useState<Gesture | null>(null);
  // Le toast revient à chaque arrivée sur la timeline, « Plus tard » le ferme pour cette visite.
  const [toastOpen, setToastOpen] = useState(true);
  const [toastLeaving, setToastLeaving] = useState(false);
  // Le toast reste monté le temps de sa sortie animée ; le délai de secours couvre le mode mouvement réduit.
  const closeToast = () => {
    setToastLeaving(true);
    window.setTimeout(() => {
      setToastOpen(false);
      setToastLeaving(false);
    }, 200);
  };
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Modifications non enregistrées du formulaire de la scène sélectionnée.
  const [sceneDirty, setSceneDirty] = useState(false);
  // Action en attente de confirmation (quitter une scène modifiée, supprimer une scène ou une fin).
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [linkMenu, setLinkMenu] = useState<LinkMenu | null>(null);
  // Édition : l'aperçu remplace le canevas, le panneau de droite reste celui de la timeline.
  const [editing, setEditing] = useState(false);
  // Bouton à deux positions : maquettes affichées dans les nœuds, ou masquées (nœuds plus compacts).
  const [previews, setPreviews] = useState(true);
  // Miniatures repliées, par nœud (le bandeau reste visible).
  const [collapsedThumbs, setCollapsedThumbs] = useState<ReadonlySet<string>>(() => new Set());
  // Sortie survolée (ligne du nœud, port ou liste du panneau) : on met en avant son lien.
  const [hoverOutput, setHoverOutput] = useState<{ nodeId: string; key: string } | null>(null);
  const notify = useNotify();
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
  const originX = Math.min(0, ...nodes.map((n) => n.position.x));
  const originY = Math.min(0, ...nodes.map((n) => n.position.y));
  const width = Math.max(900, ...nodes.map((n) => n.position.x + NODE_W + 240));
  const height = Math.max(600, ...nodes.map((n) => n.position.y + nodeHeight(n, previews, collapsedThumbs.has(n.id)) + 200));
  const view = useCanvasView({ width: width - originX, height: height - originY, origin: { x: originX, y: originY } });
  const { zoom, pan } = view;

  const labelOf = (id: string | null) => {
    if (id === null) return 'non reliée';
    const target = scenes.find((s) => s.id === id) ?? sorties.find((s) => s.id === id);
    return target ? target.titre || target.id : 'cible introuvable';
  };

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      onChanged();
    } catch (e) {
      notify('error', errorMessage(e));
      setOverrides({});
    }
  };

  const toCanvas = (clientX: number, clientY: number): Position => {
    const r = canvasRef.current?.getBoundingClientRect();
    // Le canvas est mis à l'échelle : on repasse en coordonnées du canvas non zoomé.
    return { x: (clientX - (r?.left ?? 0)) / zoom, y: (clientY - (r?.top ?? 0)) / zoom };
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
        const dx = (e.clientX - gesture.startX) / zoom;
        const dy = (e.clientY - gesture.startY) / zoom;
        // Seuil en pixels écran, pour qu'un simple clic ne déplace jamais la carte.
        const moved = gesture.moved || Math.hypot(e.clientX - gesture.startX, e.clientY - gesture.startY) > DRAG_THRESHOLD;
        if (moved) {
          setOverrides((o) => ({
            ...o,
            [gesture.id]: { x: gesture.origX + dx, y: gesture.origY + dy },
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
          x: gesture.origX + (e.clientX - gesture.startX) / zoom,
          y: gesture.origY + (e.clientY - gesture.startY) / zoom,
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
  }, [gesture, zoom]);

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
  // Quand la confirmation est demandée, la sélection ne change qu'après accord : l'appelant doit alors s'arrêter.
  const commitSelect = (id: string) => {
    setSceneDirty(false);
    setSelectedId(id);
    if (!scenes.some((s) => s.id === id)) setEditing(false);
  };

  const select = (id: string): boolean => {
    if (id !== selectedId && sceneDirty) {
      setConfirmation({
        title: 'Quitter cette scène ?',
        description: 'Des modifications ne sont pas enregistrées.',
        confirmLabel: 'Quitter',
        cancelLabel: 'Rester',
        onConfirm: () => commitSelect(id),
      });
      return false;
    }
    commitSelect(id);
    return true;
  };

  const startEdit = (id: string) => {
    setMenu(null);
    if (select(id)) setEditing(true);
  };

  // Double-clic : la carte zoome d'abord, puis l'aperçu prend la place du canevas.
  const [opening, setOpening] = useState<string | null>(null);
  const openTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(openTimer.current), []);
  const openWithZoom = (id: string) => {
    setMenu(null);
    setOpening(id);
    window.clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => {
      setOpening(null);
      startEdit(id);
    }, OPEN_ZOOM_MS);
  };

  // En édition, ← / → passent à la scène voisine.
  useEffect(() => {
    if (!editing || !selectedId) return;
    const ids = scenes.map((s) => s.id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [role="dialog"]')) return;
      const next = neighbourSceneId(ids, selectedId, e.key === 'ArrowLeft' ? -1 : 1);
      if (next !== selectedId) select(next);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // select dépend de la scène sélectionnée et de ses modifications : relancé à chaque changement.
  }, [editing, selectedId, scenes, sceneDirty]);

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
      notify('error', 'Lien impossible à retirer sur cette sortie.');
      return;
    }
    void run(() => updateScene(jobId, scene.id, changes));
  };

  const applySceneChanges = (scene: Scene, changes: SceneChanges | null) => {
    setMenu(null);
    if (!changes) {
      notify('error', 'Action impossible : pas de cible disponible ou limite de sorties atteinte.');
      return;
    }
    void run(() => updateScene(jobId, scene.id, changes));
  };

  const removeNode = (n: TimelineNode) => {
    setMenu(null);
    if (n.kind === 'scene') {
      setConfirmation({
        title: 'Supprimer cette scène ?',
        confirmLabel: 'Supprimer',
        cancelLabel: 'Annuler',
        onConfirm: () => void run(() => deleteScene(jobId, n.id)).then(() => setSelectedId((id) => (id === n.id ? null : id))),
      });
      return;
    }
    setConfirmation({
      title: 'Supprimer cette fin ?',
      confirmLabel: 'Supprimer',
      cancelLabel: 'Annuler',
      onConfirm: () => void run(() => updateSorties(jobId, sorties.filter((s) => s.id !== n.id))),
    });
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
    const items: MenuItem[] = [
      { key: 'edit', label: 'Éditer la scène', onSelect: () => startEdit(scene.id) },
      ...(scene.html ? [] : [{
        key: 'generate',
        label: 'Générer la maquette',
        disabled: !editable,
        onSelect: () => { setMenu(null); onGenerate(scene.id); },
      }]),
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
      { key: 'delete', label: 'Supprimer la scène', danger: true, disabled: !linkable, onSelect: () => removeNode(n) },
    );
    return items;
  };

  const addEmptyScene = () => run(() => insertScene(jobId, scenes.length));

  const links = nodes.flatMap((n) =>
    n.outputs.flatMap((o, i) => {
      if (o.target === null) return [];
      const to = nodes.find((t) => t.id === o.target);
      if (!to) return [];
      const from = outputPoint(n, i, previews, collapsedThumbs.has(n.id));
      const into = inputPoint(to);
      const kind = n.kind === 'scene' && n.interactive ? 'tl-link-interactive' : 'tl-link-classic';
      const hot = hoverOutput?.nodeId === n.id && hoverOutput.key === o.key;
      return [{ key: `${n.id}-${o.key}`, d: curve(from, into), cls: hot ? `${kind} tl-link-hot` : kind, fromId: n.id, outputKey: o.key }];
    }),
  );

  const ghost =
    gesture?.type === 'link'
      ? curve({ x: gesture.fromX, y: gesture.fromY }, { x: gesture.toX, y: gesture.toY })
      : null;

  const openMenuNode = menu ? nodes.find((n) => n.id === menu.id) : undefined;

  // Le worker génère les maquettes par lots de MOCKUP_PARALLEL (voir server/worker.mjs) : les premières scènes sans html sont en cours.
  const inProgressIds = new Set(scenes.filter((s) => !s.html).slice(0, MOCKUP_PARALLEL).map((s) => s.id));
  const isGenerating = (sceneId: string) => generating && inProgressIds.has(sceneId);
  const thumbStatus = generating ? 'En attente de génération' : 'Pas de maquette : clic droit › Générer la maquette';

  // Bloc Actions du panneau : barre d'icônes en tête, sorties en liste dessous.
  const editingScene = editing && selected?.kind === 'scene' ? selected.scene : null;

  const actionBar = selected ? (() => {
    const items = menuItems(selected);
    const primary = items.filter((i) => PANEL_PRIMARY_KEYS.includes(i.key));
    return (
        <div className="tl-action-bar" role="toolbar" aria-label="Actions de la scène">
          {primary.map((item) => {
            const label = item.key === 'type' && selected.kind !== 'sortie'
              ? (selected.interactive ? 'Classique' : 'Interactive')
              : PANEL_ACTION_LABEL[item.key] ?? item.label;
            return (
              <button
                key={item.key}
                type="button"
                className={`tl-action${item.danger ? ' danger' : ''}`}
                disabled={item.disabled}
                title={item.label}
                aria-label={item.label}
                onClick={item.onSelect}
              >
                {PANEL_ICONS[item.key]}
                <span>{label}</span>
              </button>
            );
          })}
        </div>
    );
  })() : null;

  const outputsBlock = selected?.kind === 'scene' && selected.interactive ? (() => {
    const outputScene = selected;
    return (
          <section className="tl-outputs" aria-label="Sorties">
            <div className="tl-outputs-head">
              <span>Sorties</span>
              <span className="muted small">{outputScene.outputs.length}</span>
            </div>
            <ul className="tl-outputs-list">
              {outputScene.outputs.map((o, i) => {
                const hot = hoverOutput?.nodeId === outputScene.id && hoverOutput.key === o.key;
                return (
                <li
                  key={i}
                  className={`tl-output${hot ? ' tl-output-hot' : ''}`}
                  onMouseEnter={() => setHoverOutput({ nodeId: outputScene.id, key: o.key })}
                  onMouseLeave={() => setHoverOutput(null)}
                >
                  <span className="tl-exit-num" aria-hidden="true">{i + 1}</span>
                  <span className="tl-output-text">
                    <strong>{o.label}</strong>
                    <span className="muted small">{o.target ? `→ ${labelOf(o.target)}` : 'Non reliée'}</span>
                  </span>
                  <button
                    type="button"
                    className="tl-output-remove"
                    aria-label={`Retirer la sortie « ${o.label} »`}
                    title="Retirer la sortie"
                    disabled={!linkable || !canRemoveOutput(outputScene.scene)}
                    onClick={() => applySceneChanges(outputScene.scene, removeOutputChanges(outputScene.scene, i))}
                  >
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </li>
                );
              })}
            </ul>
            <button
              type="button"
              className="tl-output-add"
              disabled={!linkable || !canAddOutput(outputScene.scene)}
              onClick={() => applySceneChanges(outputScene.scene, addOutputChanges(outputScene.scene))}
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
              Ajouter une sortie
            </button>
          </section>
    );
  })() : null;

  return (
    <section className="panel tl-screen">
      {!linkable && <p className="muted small">Lecture seule : le storyboard est figé.</p>}

      <div className="tl-body">
        <div
          ref={view.viewportRef}
          data-tour="timeline-canvas"
          hidden={editingScene !== null}
          className={`tl-viewport${view.dragging ? ' is-dragging' : ''}`}
          onPointerDown={(e) => {
            setMenu(null);
            setLinkMenu(null);
            view.viewportProps.onPointerDown(e);
          }}
          onPointerMove={view.viewportProps.onPointerMove}
          onPointerUp={view.viewportProps.onPointerUp}
          onPointerCancel={view.viewportProps.onPointerCancel}
        >
          {(mockups || statusSlot) && (
            <div className="tl-top-dock" onPointerDown={(e) => e.stopPropagation()}>
              {mockups && (
                <Button onClick={mockups.onStart}>
                  Générer les maquettes
                </Button>
              )}
              {statusSlot}
            </div>
          )}
          {mockups && toastOpen && (
            <div className={`tl-toast${toastLeaving ? ' is-leaving' : ''}`} role="status" onPointerDown={(e) => e.stopPropagation()}>
              <p><strong>Générer les maquettes ?</strong></p>
              <p className="muted small">C’est la première étape utile : elles montrent le rendu de chaque scène.</p>
              <div className="tl-toast-actions">
                <Button appearance="secondary" onClick={closeToast}>Plus tard</Button>
                <Button
                  onClick={() => {
                    closeToast();
                    mockups.onStart();
                  }}
                >
                  Oui
                </Button>
              </div>
            </div>
          )}
          <div className="tl-control-bar" data-tour="timeline-controls" onPointerDown={(e) => e.stopPropagation()}>
            <CanvasZoomControls
              className="canvas-toolbar"
              zoom={zoom}
              onZoomIn={view.zoomIn}
              onZoomOut={view.zoomOut}
              onRecenter={view.recenter}
            />
            <div className="canvas-toolbar tl-control-actions">
              <ThemeDialog jobId={jobId} theme={storyboard.theme} disabled={!editable} hasMockups={storyboard.scenes.some((s) => !!s.html)} onChanged={onChanged} />
              <button
                type="button"
                aria-pressed={previews}
                aria-label={previews ? 'Maquettes affichées' : 'Maquettes masquées'}
                title={previews ? 'Maquettes affichées' : 'Maquettes masquées'}
                onClick={() => setPreviews((v) => !v)}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
                  <circle cx="12" cy="12" r="3" />
                  {!previews && <path d="M3 3l18 18" />}
                </svg>
              </button>
              {linkable && (
                <button
                  type="button"
                  aria-label="Ajouter une scène vide"
                  title="Ajouter une scène vide"
                  onClick={() => void addEmptyScene()}
                  disabled={scenes.length >= 12}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
              )}
            </div>
          </div>
          <div className="tl-legend" data-tour="timeline-legend" aria-label="Légende">
            <span><i className="tl-swatch tl-swatch-classic" /> Scène</span>
            <span><i className="tl-swatch tl-swatch-interactive" /> Interaction</span>
            <span><i className="tl-swatch tl-swatch-sortie" /> Fin</span>
          </div>
          {video && (
            <div className="tl-video-dock" onPointerDown={(e) => e.stopPropagation()}>
              <span
                className="tl-video-tip"
                title={video.frozen || videoReady ? undefined : `Pour générer la vidéo, il manque : ${issues.join(' ; ')}.`}
              >
                <button
                  type="button"
                  data-tour="timeline-video"
                  className={`video-btn${videoReady && !video.frozen ? ' is-ready' : ''}`}
                  onClick={video.onVideo}
                  disabled={!video.frozen && !videoReady}
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                    <path d="M8 5.5v13l10.5-6.5z" />
                  </svg>
                  {video.frozen ? 'Voir la vidéo' : 'Générer la vidéo'}
                </button>
              </span>
            </div>
          )}
          <div
            className="tl-canvas"
            ref={canvasRef}
            style={{ width, height, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            <svg className={`tl-links${hoverOutput ? ' is-hovering' : ''}`} width={width} height={height} aria-hidden="true">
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
              const variant = n.kind === 'sortie' || isFinNode(n) ? 'tl-sortie' : !n.scene.html || sansEntree.has(n.id) ? 'tl-empty' : n.interactive ? 'tl-interactive' : 'tl-classic';
              const cls = ['tl-node', variant, selectedId === n.id && 'tl-selected', opening === n.id && 'tl-opening'].filter(Boolean).join(' ');
              const title = n.kind === 'scene' ? n.scene.titre : n.sortie.titre;
              const kind = n.kind === 'sortie' || isFinNode(n) ? KIND_LABEL.sortie : n.interactive ? KIND_LABEL.interactive : KIND_LABEL.classic;
              const isInteractive = n.kind === 'scene' && n.interactive;
              return (
                <div
                  key={n.id}
                  className={cls}
                  style={{ left: n.position.x, top: n.position.y, width: NODE_W, height: nodeHeight(n, previews, collapsedThumbs.has(n.id)) }}
                  onPointerDown={(e) => pressNode(e, n)}
                  onDoubleClick={() => n.kind === 'scene' && openWithZoom(n.id)}
                  onContextMenu={(e) => openMenu(e, n)}
                  data-node-id={n.id}
                >
                  <span className="tl-port tl-port-in" data-input-node={n.id} aria-hidden="true" />
                  <div className="tl-node-head">
                    <span className="tl-node-kind">{kind}</span>
                    <span className="tl-node-title">{title}</span>
                  </div>
                  {n.kind === 'scene' && !isFinNode(n) && <div className="tl-node-meta">Durée : {n.scene.duree} sec</div>}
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
                          ) : isGenerating(n.scene.id) ? (
                            <div className="tl-thumb-generating" role="img" aria-label="Génération en cours">
                              <MatrixRain />
                              <span className="tl-thumb-generating-label small">Génération en cours…</span>
                            </div>
                          ) : (
                            <span className="tl-thumb-empty small">{thumbStatus}</span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {showsOutputRows(n) && n.outputs.map((o, i) => {
                    const hot = hoverOutput?.nodeId === n.id && hoverOutput.key === o.key;
                    return (
                      <div
                        key={o.key}
                        className={`tl-row${hot ? ' tl-row-hot' : ''}`}
                        onMouseEnter={() => setHoverOutput({ nodeId: n.id, key: o.key })}
                        onMouseLeave={() => setHoverOutput(null)}
                      >
                        {isInteractive && <span className="tl-exit-num" aria-hidden="true">{i + 1}</span>}
                        <span className="tl-choice-text" title={`${o.label} → ${labelOf(o.target)}`}>
                          <strong>{o.label}</strong> → {labelOf(o.target)}
                        </span>
                      </div>
                    );
                  })}
                  {n.outputs.map((o, i) => {
                    const hot = hoverOutput?.nodeId === n.id && hoverOutput.key === o.key;
                    return (
                      <span
                        key={`port-${o.key}`}
                        className={`tl-port tl-port-out${hot ? ' tl-port-hot' : ''}${isInteractive ? ' tl-port-exit' : ''}`}
                        style={{ top: outputY(n, i, previews, collapsedThumbs.has(n.id)) - (isInteractive ? EXIT_PORT_SIZE : PORT_SIZE) / 2 }}
                        data-output-node={n.id}
                        data-output-key={o.key}
                        aria-label={`Sortie ${o.label}`}
                        title={`Glisser pour relier « ${o.label} » à une scène`}
                        onPointerDown={(e) => startLink(e, n, i)}
                        onMouseEnter={() => setHoverOutput({ nodeId: n.id, key: o.key })}
                        onMouseLeave={() => setHoverOutput(null)}
                      >
                        {isInteractive && i + 1}
                      </span>
                    );
                  })}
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

        {editingScene && (
          <div className="tl-edit">
            <div className="tl-edit-head">
              <button
                type="button"
                className="tl-edit-close"
                aria-label="Fermer l'édition"
                title="Retour à la timeline"
                onClick={() => setEditing(false)}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <div className="tl-edit-preview">
              {renderPreview(editingScene)}
              {editingScene.type === 'interactive' && editingScene.html && (editingScene.choix?.length ?? 0) > 0 && (
                <ButtonZoneEditor
                  key={editingScene.id}
                  jobId={jobId}
                  scene={editingScene}
                  editable={linkable}
                  onChanged={onChanged}
                />
              )}
            </div>
          </div>
        )}

        <aside className="tl-panel" data-tour="timeline-panel" aria-label="Détails de la sélection">
          {selected ? (
            <>
              {selected.kind === 'sortie' && <h3 className="tl-panel-title">{selected.sortie.titre}</h3>}
              {selected.kind === 'scene' && (
                <SceneDetails
                  key={selected.scene.id}
                  jobId={jobId}
                  scene={selected.scene}
                  finished={!generating}
                  editable={linkable}
                  onChanged={onChanged}
                  onDirtyChange={setSceneDirty}
                  actions={actionBar}
                  outputs={outputsBlock}
                />
              )}
              {selected.kind === 'sortie' && actionBar}
            </>
          ) : (
            <div className="tl-panel-empty">
              <p className="muted">Sélectionnez une scène pour voir les actions possibles. Double-cliquez une scène pour l’éditer.</p>
            </div>
          )}
        </aside>
      </div>
      {confirmation && (
        <ConfirmationDialog
          open
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          cancelLabel={confirmation.cancelLabel}
          dismissible
          onConfirm={() => {
            // La modale se ferme avant l'action : le toast d'erreur ne reste pas masqué derrière elle.
            setConfirmation(null);
            confirmation.onConfirm();
          }}
          onOpenChange={(ouvert) => {
            if (!ouvert) setConfirmation(null);
          }}
        />
      )}
    </section>
  );
}
