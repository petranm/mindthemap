import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  GitBranch,
  Trash2,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Search,
  Link2,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Paperclip,
  ExternalLink,
  LayoutGrid,
  GripVertical,
  RotateCcw,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import type { MindMapLayout, MindMapProject } from '../types';
import { getNodesBounds, getVisibleNodes } from '../lib/mindmapLayout';

interface MindMapCanvasProps {
  project: MindMapProject;
  selectedNodeId: string | null;
  readOnly: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onSelectNode: (nodeId: string | null) => void;
  onUpdateNodeText: (nodeId: string, text: string) => void;
  onMoveNode: (nodeId: string, x: number, y: number, commit: boolean) => void;
  onAddChildNode: (parentId: string) => void;
  onAddSiblingNode: (nodeId: string) => void;
  onDeleteNode: (nodeId: string) => void;
  onToggleCollapse: (nodeId: string) => void;
  onChangeLayout: (layout: MindMapLayout) => void;
  onAddCrossLink: (fromId: string, toId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
}

type MenuId = 'layout' | 'search' | 'actions' | 'zoom';

interface MenuPrefs {
  collapsed: boolean;
  customPos: { x: number; y: number } | null;
}

type AllMenuPrefs = Record<MenuId, MenuPrefs>;

const MENU_STORAGE_KEY = 'denkveld_canvas_menus_v1';

const DEFAULT_MENU_PREFS: AllMenuPrefs = {
  layout: { collapsed: false, customPos: null },
  search: { collapsed: false, customPos: null },
  actions: { collapsed: false, customPos: null },
  zoom: { collapsed: false, customPos: null },
};

function loadMenuPrefs(): AllMenuPrefs {
  try {
    const raw = localStorage.getItem(MENU_STORAGE_KEY);
    if (!raw) return DEFAULT_MENU_PREFS;
    const parsed = JSON.parse(raw) as Partial<AllMenuPrefs>;
    return {
      layout: { ...DEFAULT_MENU_PREFS.layout, ...parsed.layout },
      search: { ...DEFAULT_MENU_PREFS.search, ...parsed.search },
      actions: { ...DEFAULT_MENU_PREFS.actions, ...parsed.actions },
      zoom: { ...DEFAULT_MENU_PREFS.zoom, ...parsed.zoom },
    };
  } catch {
    return DEFAULT_MENU_PREFS;
  }
}

const LAYOUT_OPTIONS: Array<{ id: MindMapLayout; label: string }> = [
  { id: 'radial', label: 'Radiaal' },
  { id: 'tree', label: 'Boom' },
  { id: 'timeline', label: 'Tijdlijn' },
  { id: 'free', label: 'Vrij' },
];

function clamp(value: number, min: number, max: number): number {
  if (max <= min) return min;
  return Math.min(max, Math.max(min, value));
}

export const MindMapCanvas: React.FC<MindMapCanvasProps> = ({
  project,
  selectedNodeId,
  readOnly,
  canUndo,
  canRedo,
  onSelectNode,
  onUpdateNodeText,
  onMoveNode,
  onAddChildNode,
  onAddSiblingNode,
  onDeleteNode,
  onToggleCollapse,
  onChangeLayout,
  onAddCrossLink,
  onUndo,
  onRedo,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRefs = useRef<Record<MenuId, HTMLDivElement | null>>({
    layout: null,
    search: null,
    actions: null,
    zoom: null,
  });

  const [canvasSize, setCanvasSize] = useState({ width: 960, height: 640 });
  const [menuSizes, setMenuSizes] = useState<Record<MenuId, { width: number; height: number }>>({
    layout: { width: 290, height: 48 },
    search: { width: 220, height: 48 },
    actions: { width: 340, height: 54 },
    zoom: { width: 230, height: 54 },
  });
  const [menuPrefs, setMenuPrefs] = useState<AllMenuPrefs>(() => loadMenuPrefs());
  const [draggingMenuId, setDraggingMenuId] = useState<MenuId | null>(null);
  const menuDragRef = useRef<{
    menuId: MenuId | null;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  }>({ menuId: null, startClientX: 0, startClientY: 0, startX: 0, startY: 0 });

  const [viewport, setViewport] = useState({ x: 0, y: 0, zoom: 1 });
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [linkSourceId, setLinkSourceId] = useState<string | null>(null);

  // Pointer & multi-touch gesture tracking for iPad Pro + Windows 11
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragState = useRef<{
    mode: 'none' | 'pan' | 'node' | 'pinch';
    nodeId?: string;
    startClientX: number;
    startClientY: number;
    startViewX: number;
    startViewY: number;
    startNodeX: number;
    startNodeY: number;
    moved: boolean;
    initialPinchDist: number;
    initialZoom: number;
    initialPinchCenterX: number;
    initialPinchCenterY: number;
  }>({
    mode: 'none',
    startClientX: 0,
    startClientY: 0,
    startViewX: 0,
    startViewY: 0,
    startNodeX: 0,
    startNodeY: 0,
    moved: false,
    initialPinchDist: 0,
    initialZoom: 1,
    initialPinchCenterX: 0,
    initialPinchCenterY: 0,
  });

  // Persist floating menu layout preferences
  useEffect(() => {
    try {
      localStorage.setItem(MENU_STORAGE_KEY, JSON.stringify(menuPrefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [menuPrefs]);

  // Track canvas dimensions so floating menus always stay cleanly inside the visible area
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Measure floating menu boxes whenever collapsed state or layout changes
  useLayoutEffect(() => {
    const ids: MenuId[] = ['layout', 'search', 'actions', 'zoom'];
    setMenuSizes((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of ids) {
        const node = menuRefs.current[id];
        if (!node) continue;
        const w = node.offsetWidth;
        const h = node.offsetHeight;
        if (w > 0 && h > 0 && (prev[id].width !== w || prev[id].height !== h)) {
          next[id] = { width: w, height: h };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [menuPrefs, searchQuery, readOnly, canvasSize]);

  // Compute safe non-overlapping default positions and clamp any custom positions inside viewport
  const computedPositions = useMemo(() => {
    const margin = 12;
    const gap = 10;
    const w = canvasSize.width;
    const h = canvasSize.height;

    const lSize = menuSizes.layout;
    const sSize = menuSizes.search;
    const aSize = menuSizes.actions;
    const zSize = menuSizes.zoom;

    const topCanSitSideBySide = lSize.width + sSize.width + margin * 2 + gap <= w;
    const bottomCanSitSideBySide = aSize.width + zSize.width + margin * 2 + gap <= w;

    const defaults: Record<MenuId, { x: number; y: number }> = {
      layout: { x: margin, y: margin },
      search: topCanSitSideBySide
        ? { x: w - sSize.width - margin, y: margin }
        : { x: w - sSize.width - margin, y: margin + lSize.height + gap },
      actions: { x: margin, y: h - aSize.height - margin },
      zoom: bottomCanSitSideBySide
        ? { x: w - zSize.width - margin, y: h - zSize.height - margin }
        : { x: w - zSize.width - margin, y: h - aSize.height - zSize.height - margin - gap },
    };

    const resolve = (id: MenuId, size: { width: number; height: number }) => {
      const custom = menuPrefs[id].customPos;
      const raw = custom || defaults[id];
      return {
        x: clamp(raw.x, 8, Math.max(8, w - size.width - 8)),
        y: clamp(raw.y, 8, Math.max(8, h - size.height - 8)),
      };
    };

    return {
      layout: resolve('layout', lSize),
      search: resolve('search', sSize),
      actions: resolve('actions', aSize),
      zoom: resolve('zoom', zSize),
    };
  }, [canvasSize, menuSizes, menuPrefs]);

  const hasCustomizedMenus = useMemo(
    () =>
      (['layout', 'search', 'actions', 'zoom'] as MenuId[]).some(
        (id) => menuPrefs[id].customPos !== null || menuPrefs[id].collapsed
      ),
    [menuPrefs]
  );

  const toggleMenuCollapsed = (id: MenuId) => {
    setMenuPrefs((prev) => ({
      ...prev,
      [id]: { ...prev[id], collapsed: !prev[id].collapsed },
    }));
  };

  const resetAllMenus = () => {
    setMenuPrefs(DEFAULT_MENU_PREFS);
  };

  const handleMenuGripPointerDown = (menuId: MenuId, e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const pos = computedPositions[menuId];
    menuDragRef.current = {
      menuId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: pos.x,
      startY: pos.y,
    };
    setDraggingMenuId(menuId);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleMenuGripPointerMove = (menuId: MenuId, e: React.PointerEvent) => {
    if (menuDragRef.current.menuId !== menuId) return;
    e.stopPropagation();
    const dx = e.clientX - menuDragRef.current.startClientX;
    const dy = e.clientY - menuDragRef.current.startClientY;
    const size = menuSizes[menuId];
    const nextX = clamp(
      Math.round(menuDragRef.current.startX + dx),
      8,
      Math.max(8, canvasSize.width - size.width - 8)
    );
    const nextY = clamp(
      Math.round(menuDragRef.current.startY + dy),
      8,
      Math.max(8, canvasSize.height - size.height - 8)
    );
    setMenuPrefs((prev) => ({
      ...prev,
      [menuId]: {
        ...prev[menuId],
        customPos: { x: nextX, y: nextY },
      },
    }));
  };

  const handleMenuGripPointerUp = (menuId: MenuId, e: React.PointerEvent) => {
    if (menuDragRef.current.menuId !== menuId) return;
    e.stopPropagation();
    menuDragRef.current.menuId = null;
    setDraggingMenuId(null);
  };

  const visibleNodes = useMemo(() => getVisibleNodes(project.nodes), [project.nodes]);
  const visibleMap = useMemo(() => new Map(visibleNodes.map((n) => [n.id, n])), [visibleNodes]);

  const childrenCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const node of project.nodes) {
      if (node.parentId) {
        counts.set(node.parentId, (counts.get(node.parentId) || 0) + 1);
      }
    }
    return counts;
  }, [project.nodes]);

  const matchingNodeIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return new Set<string>();
    return new Set(
      visibleNodes
        .filter(
          (n) =>
            n.text.toLowerCase().includes(q) ||
            n.notes.toLowerCase().includes(q) ||
            n.links.some((l) => l.title.toLowerCase().includes(q) || l.url.toLowerCase().includes(q))
        )
        .map((n) => n.id)
    );
  }, [searchQuery, visibleNodes]);

  const fitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const bounds = getNodesBounds(visibleNodes);
    const padX = 96;
    const padY = 148;
    const scaleX = rect.width / (bounds.width + padX);
    const scaleY = rect.height / (bounds.height + padY);
    const nextZoom = Math.min(1.15, Math.max(0.35, Math.min(scaleX, scaleY)));
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    setViewport({
      zoom: nextZoom,
      x: rect.width / 2 - centerX * nextZoom,
      y: rect.height / 2 - centerY * nextZoom,
    });
  }, [visibleNodes]);

  useEffect(() => {
    fitToScreen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // Windows 11 & iPad Magic Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isInput) {
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) onRedo();
        } else if (canUndo) {
          onUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !isInput) {
        e.preventDefault();
        if (canRedo) onRedo();
        return;
      }

      if (isInput || editingNodeId || readOnly) return;

      if (e.key === 'Tab' && selectedNodeId) {
        e.preventDefault();
        onAddChildNode(selectedNodeId);
      } else if (e.key === 'Enter' && selectedNodeId) {
        e.preventDefault();
        onAddSiblingNode(selectedNodeId);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeId) {
        const node = visibleMap.get(selectedNodeId);
        if (node && node.parentId !== null) {
          e.preventDefault();
          onDeleteNode(selectedNodeId);
        }
      } else if (e.key === 'F2' && selectedNodeId) {
        const node = visibleMap.get(selectedNodeId);
        if (node) {
          e.preventDefault();
          setEditingNodeId(node.id);
          setEditingText(node.text);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedNodeId,
    editingNodeId,
    readOnly,
    canUndo,
    canRedo,
    visibleMap,
    onAddChildNode,
    onAddSiblingNode,
    onDeleteNode,
    onUndo,
    onRedo,
  ]);

  const handleWheel = (e: React.WheelEvent) => {
    if ((e.target as HTMLElement).closest('[data-canvas-ui]')) return;
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.09 : 0.92;
    setViewport((prev) => {
      const nextZoom = Math.min(2.4, Math.max(0.25, prev.zoom * factor));
      const worldX = (mouseX - prev.x) / prev.zoom;
      const worldY = (mouseY - prev.y) / prev.zoom;
      return {
        zoom: nextZoom,
        x: mouseX - worldX * nextZoom,
        y: mouseY - worldY * nextZoom,
      };
    });
  };

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-canvas-ui]')) return;

    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    if (activePointers.current.size === 2) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const cx = (pts[0].x + pts[1].x) / 2;
      const cy = (pts[0].y + pts[1].y) / 2;
      dragState.current = {
        ...dragState.current,
        mode: 'pinch',
        initialPinchDist: Math.max(10, dist),
        initialZoom: viewport.zoom,
        initialPinchCenterX: cx,
        initialPinchCenterY: cy,
        startViewX: viewport.x,
        startViewY: viewport.y,
      };
      return;
    }

    const nodeEl = (e.target as HTMLElement).closest('[data-node-id]') as HTMLElement | null;
    if (nodeEl) {
      const nodeId = nodeEl.dataset.nodeId!;
      if (linkSourceId) {
        if (linkSourceId !== nodeId && !readOnly) {
          onAddCrossLink(linkSourceId, nodeId);
        }
        setLinkSourceId(null);
        return;
      }

      onSelectNode(nodeId);
      const node = visibleMap.get(nodeId);
      if (node && !readOnly && !editingNodeId) {
        dragState.current = {
          mode: 'node',
          nodeId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startViewX: viewport.x,
          startViewY: viewport.y,
          startNodeX: node.x,
          startNodeY: node.y,
          moved: false,
          initialPinchDist: 0,
          initialZoom: viewport.zoom,
          initialPinchCenterX: 0,
          initialPinchCenterY: 0,
        };
      }
    } else {
      setLinkSourceId(null);
      if (!editingNodeId) {
        onSelectNode(null);
      }
      dragState.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startViewX: viewport.x,
        startViewY: viewport.y,
        startNodeX: 0,
        startNodeY: 0,
        moved: false,
        initialPinchDist: 0,
        initialZoom: viewport.zoom,
        initialPinchCenterX: 0,
        initialPinchCenterY: 0,
      };
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (!activePointers.current.has(e.pointerId)) return;
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (dragState.current.mode === 'pinch' && activePointers.current.size === 2) {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const cx = (pts[0].x + pts[1].x) / 2 - rect.left;
      const cy = (pts[0].y + pts[1].y) / 2 - rect.top;

      const scaleFactor = dist / dragState.current.initialPinchDist;
      const nextZoom = Math.min(2.4, Math.max(0.25, dragState.current.initialZoom * scaleFactor));

      const prevCenterX = dragState.current.initialPinchCenterX - rect.left;
      const prevCenterY = dragState.current.initialPinchCenterY - rect.top;
      const worldX = (prevCenterX - dragState.current.startViewX) / dragState.current.initialZoom;
      const worldY = (prevCenterY - dragState.current.startViewY) / dragState.current.initialZoom;

      setViewport({
        zoom: nextZoom,
        x: cx - worldX * nextZoom,
        y: cy - worldY * nextZoom,
      });
      return;
    }

    if (dragState.current.mode === 'pan') {
      const dx = e.clientX - dragState.current.startClientX;
      const dy = e.clientY - dragState.current.startClientY;
      setViewport((prev) => ({
        ...prev,
        x: dragState.current.startViewX + dx,
        y: dragState.current.startViewY + dy,
      }));
    } else if (dragState.current.mode === 'node' && dragState.current.nodeId) {
      const dx = (e.clientX - dragState.current.startClientX) / viewport.zoom;
      const dy = (e.clientY - dragState.current.startClientY) / viewport.zoom;
      if (Math.hypot(dx, dy) > 4) {
        dragState.current.moved = true;
      }
      if (dragState.current.moved) {
        onMoveNode(
          dragState.current.nodeId,
          Math.round(dragState.current.startNodeX + dx),
          Math.round(dragState.current.startNodeY + dy),
          false
        );
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    activePointers.current.delete(e.pointerId);
    if (dragState.current.mode === 'node' && dragState.current.nodeId && dragState.current.moved) {
      const dx = (e.clientX - dragState.current.startClientX) / viewport.zoom;
      const dy = (e.clientY - dragState.current.startClientY) / viewport.zoom;
      onMoveNode(
        dragState.current.nodeId,
        Math.round(dragState.current.startNodeX + dx),
        Math.round(dragState.current.startNodeY + dy),
        true
      );
    }
    if (activePointers.current.size === 0) {
      dragState.current.mode = 'none';
    }
  };

  const commitInlineEdit = () => {
    if (editingNodeId) {
      const trimmed = editingText.trim();
      if (trimmed) {
        onUpdateNodeText(editingNodeId, trimmed);
      }
      setEditingNodeId(null);
    }
  };

  const selectedNode = selectedNodeId ? visibleMap.get(selectedNodeId) || null : null;
  const activeLayoutLabel = LAYOUT_OPTIONS.find((o) => o.id === project.layout)?.label || 'Vrij';

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      style={{ touchAction: 'none' }}
      className="relative flex-1 w-full h-full overflow-hidden bg-slate-50 dark:bg-slate-950 canvas-dot-grid select-none"
    >
      {/* Transformed World Layer */}
      <div
        style={{
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute top-0 left-0 w-0 h-0"
      >
        {/* SVG Connections */}
        <svg
          width="8000"
          height="8000"
          viewBox="-4000 -4000 8000 8000"
          className="absolute -left-[4000px] -top-[4000px] pointer-events-none overflow-visible"
        >
          {visibleNodes
            .filter((n) => n.parentId && visibleMap.has(n.parentId))
            .map((node) => {
              const parent = visibleMap.get(node.parentId!)!;
              const dx = (node.x - parent.x) * 0.5;
              const d = `M ${parent.x} ${parent.y} C ${parent.x + dx} ${parent.y}, ${node.x - dx} ${node.y}, ${node.x} ${node.y}`;
              return (
                <path
                  key={`edge_${node.id}`}
                  d={d}
                  fill="none"
                  stroke={node.color}
                  strokeWidth={2.5}
                  strokeOpacity={0.72}
                />
              );
            })}

          {project.crossLinks
            .filter((cl) => visibleMap.has(cl.fromId) && visibleMap.has(cl.toId))
            .map((cl) => {
              const from = visibleMap.get(cl.fromId)!;
              const to = visibleMap.get(cl.toId)!;
              const mx = (from.x + to.x) / 2;
              const my = (from.y + to.y) / 2 - 60;
              return (
                <g key={cl.id}>
                  <path
                    d={`M ${from.x} ${from.y} Q ${mx} ${my} ${to.x} ${to.y}`}
                    fill="none"
                    stroke="#64748B"
                    strokeWidth={1.75}
                    strokeDasharray="6 5"
                  />
                  {cl.label && (
                    <text
                      x={mx}
                      y={my + 16}
                      textAnchor="middle"
                      fontSize="11"
                      fill="#64748B"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {cl.label}
                    </text>
                  )}
                </g>
              );
            })}
        </svg>

        {/* Nodes */}
        {visibleNodes.map((node) => {
          const isRoot = node.parentId === null;
          const isSelected = node.id === selectedNodeId;
          const isEditing = node.id === editingNodeId;
          const isMatch = matchingNodeIds.has(node.id);
          const childCount = childrenCountMap.get(node.id) || 0;
          const firstImage = node.attachments.find((a) => a.type === 'image');

          const shapeClass =
            node.shape === 'pill'
              ? 'rounded-full'
              : node.shape === 'rectangle'
                ? 'rounded-md'
                : 'rounded-2xl';

          return (
            <div
              key={node.id}
              data-node-id={node.id}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (!readOnly) {
                  setEditingNodeId(node.id);
                  setEditingText(node.text);
                }
              }}
              style={{
                transform: `translate(${node.x}px, ${node.y}px) translate(-50%, -50%)`,
                borderColor: node.color,
                backgroundColor: isRoot ? node.color : undefined,
              }}
              className={`absolute min-w-[168px] max-w-[260px] px-4 py-2.5 border-2 transition-shadow cursor-grab active:cursor-grabbing ${shapeClass} ${
                isRoot
                  ? 'text-white shadow-md'
                  : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
              } ${
                isSelected
                  ? 'ring-4 ring-blue-500/30 dark:ring-blue-400/35 z-10'
                  : isMatch
                    ? 'ring-4 ring-amber-400/60 z-10'
                    : 'hover:shadow-md'
              }`}
            >
              {firstImage && (
                <div className="mb-2 overflow-hidden rounded-lg border border-black/10 dark:border-white/10">
                  <img
                    src={firstImage.dataUrl}
                    alt={firstImage.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-24 object-cover pointer-events-none"
                  />
                </div>
              )}

              {isEditing ? (
                <input
                  autoFocus
                  type="text"
                  value={editingText}
                  onChange={(e) => setEditingText(e.target.value)}
                  onBlur={commitInlineEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitInlineEdit();
                    } else if (e.key === 'Escape') {
                      setEditingNodeId(null);
                    }
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="w-full bg-white/95 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-semibold px-2 py-1 rounded border border-blue-500 focus:outline-none"
                />
              ) : (
                <div className={`text-center leading-snug break-words ${isRoot ? 'text-base font-bold' : 'text-sm font-semibold'}`}>
                  {node.text}
                </div>
              )}

              {(node.links.length > 0 || node.attachments.length > 0 || node.notes.trim().length > 0) && (
                <div
                  className={`mt-1.5 flex items-center justify-center gap-2 text-[11px] ${
                    isRoot ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {node.links.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 tabular-nums">
                      <ExternalLink className="w-3 h-3" />
                      {node.links.length}
                    </span>
                  )}
                  {node.attachments.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 tabular-nums">
                      <Paperclip className="w-3 h-3" />
                      {node.attachments.length}
                    </span>
                  )}
                  {node.notes.trim().length > 0 && <span>Notitie</span>}
                </div>
              )}

              {/* Collapse / Expand button for nodes with children */}
              {childCount > 0 && (
                <button
                  type="button"
                  title={node.collapsed ? 'Subtak uitklappen' : 'Subtak inklappen'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleCollapse(node.id);
                  }}
                  className="absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-sm hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  {node.collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Link Creation Banner */}
      {linkSourceId && (
        <div
          data-canvas-ui
          className="absolute top-16 left-1/2 -translate-x-1/2 z-30 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-medium flex items-center gap-3 shadow-lg"
        >
          <span>Tik op een tweede knooppunt om een dwarsverbinding te maken</span>
          <button
            type="button"
            onClick={() => setLinkSourceId(null)}
            className="px-2.5 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs cursor-pointer"
          >
            Annuleren
          </button>
        </div>
      )}

      {/* Floating Menu 1: Indeling (Movable + Collapsible) */}
      <div
        ref={(el) => {
          menuRefs.current.layout = el;
        }}
        data-canvas-ui
        style={{
          left: computedPositions.layout.x,
          top: computedPositions.layout.y,
        }}
        className={`absolute z-20 flex items-center gap-1 p-1 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm max-w-[calc(100%-16px)] ${
          draggingMenuId === 'layout' ? 'ring-2 ring-blue-500/40 shadow-md z-30' : ''
        }`}
      >
        <button
          type="button"
          title="Versleep menu Indeling"
          aria-label="Versleep menu Indeling"
          onPointerDown={(e) => handleMenuGripPointerDown('layout', e)}
          onPointerMove={(e) => handleMenuGripPointerMove('layout', e)}
          onPointerUp={(e) => handleMenuGripPointerUp('layout', e)}
          onPointerCancel={(e) => handleMenuGripPointerUp('layout', e)}
          style={{ touchAction: 'none' }}
          className="min-h-[38px] min-w-[28px] px-1 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
        >
          <GripVertical className="w-4 h-4" />
        </button>

        {menuPrefs.layout.collapsed ? (
          <button
            type="button"
            onClick={() => toggleMenuCollapsed('layout')}
            className="min-h-[38px] px-2.5 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Indeling: {activeLayoutLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>
        ) : (
          <>
            <span className="hidden xl:inline-flex items-center gap-1.5 px-2 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <LayoutGrid className="w-3.5 h-3.5" />
              Indeling
            </span>
            <div className="flex items-center gap-0.5 overflow-x-auto">
              {LAYOUT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={readOnly}
                  onClick={() => onChangeLayout(opt.id)}
                  className={`min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    project.layout === opt.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => toggleMenuCollapsed('layout')}
              title="Menu inklappen"
              aria-label="Menu Indeling inklappen"
              className="min-h-[38px] min-w-[34px] rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Floating Menu 2: Zoeken (Movable + Collapsible) */}
      <div
        ref={(el) => {
          menuRefs.current.search = el;
        }}
        data-canvas-ui
        style={{
          left: computedPositions.search.x,
          top: computedPositions.search.y,
        }}
        className={`absolute z-20 flex items-center gap-1 p-1 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm max-w-[calc(100%-16px)] ${
          draggingMenuId === 'search' ? 'ring-2 ring-blue-500/40 shadow-md z-30' : ''
        }`}
      >
        <button
          type="button"
          title="Versleep menu Zoeken"
          aria-label="Versleep menu Zoeken"
          onPointerDown={(e) => handleMenuGripPointerDown('search', e)}
          onPointerMove={(e) => handleMenuGripPointerMove('search', e)}
          onPointerUp={(e) => handleMenuGripPointerUp('search', e)}
          onPointerCancel={(e) => handleMenuGripPointerUp('search', e)}
          style={{ touchAction: 'none' }}
          className="min-h-[38px] min-w-[28px] px-1 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
        >
          <GripVertical className="w-4 h-4" />
        </button>

        {menuPrefs.search.collapsed ? (
          <button
            type="button"
            onClick={() => toggleMenuCollapsed('search')}
            className="min-h-[38px] px-2.5 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-slate-500" />
            <span>{searchQuery ? `Zoeken (${matchingNodeIds.size})` : 'Zoeken'}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>
        ) : (
          <>
            <div className="flex items-center gap-1.5 pl-1.5 pr-1">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Zoek knooppunt…"
                className="w-32 sm:w-44 min-h-[38px] bg-transparent text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
              {searchQuery && (
                <>
                  <span className="text-xs font-mono tabular-nums text-blue-600 dark:text-blue-400">
                    {matchingNodeIds.size}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Zoekopdracht wissen"
                    className="min-h-[30px] min-w-[30px] rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => toggleMenuCollapsed('search')}
              title="Menu inklappen"
              aria-label="Menu Zoeken inklappen"
              className="min-h-[38px] min-w-[34px] rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Floating Menu 3: Knooppunt-acties (Movable + Collapsible) */}
      <div
        ref={(el) => {
          menuRefs.current.actions = el;
        }}
        data-canvas-ui
        style={{
          left: computedPositions.actions.x,
          top: computedPositions.actions.y,
        }}
        className={`absolute z-20 flex items-center gap-1 p-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm max-w-[calc(100%-16px)] ${
          draggingMenuId === 'actions' ? 'ring-2 ring-blue-500/40 shadow-md z-30' : ''
        }`}
      >
        <button
          type="button"
          title="Versleep actiemenu"
          aria-label="Versleep actiemenu"
          onPointerDown={(e) => handleMenuGripPointerDown('actions', e)}
          onPointerMove={(e) => handleMenuGripPointerMove('actions', e)}
          onPointerUp={(e) => handleMenuGripPointerUp('actions', e)}
          onPointerCancel={(e) => handleMenuGripPointerUp('actions', e)}
          style={{ touchAction: 'none' }}
          className="min-h-[42px] min-w-[28px] px-1 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
        >
          <GripVertical className="w-4 h-4" />
        </button>

        {menuPrefs.actions.collapsed ? (
          <button
            type="button"
            onClick={() => toggleMenuCollapsed('actions')}
            className="min-h-[42px] px-2.5 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Bewerken</span>
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          </button>
        ) : (
          <>
            <div className="flex items-center gap-1 overflow-x-auto">
              {!readOnly && (
                <>
                  <button
                    type="button"
                    disabled={!selectedNode}
                    onClick={() => selectedNode && onAddChildNode(selectedNode.id)}
                    title="Subknooppunt toevoegen (Tab)"
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Subtak</span>
                  </button>

                  <button
                    type="button"
                    disabled={!selectedNode}
                    onClick={() => selectedNode && onAddSiblingNode(selectedNode.id)}
                    title="Broer/zus-knooppunt toevoegen (Enter)"
                    className="min-h-[42px] min-w-[42px] px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <GitBranch className="w-4 h-4" />
                    <span className="hidden xl:inline">Zustertak</span>
                  </button>

                  <button
                    type="button"
                    disabled={!selectedNode}
                    onClick={() => selectedNode && setLinkSourceId(selectedNode.id)}
                    title="Dwarsverbinding leggen"
                    className={`min-h-[42px] min-w-[42px] px-2.5 py-2 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      linkSourceId
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40'
                    }`}
                  >
                    <Link2 className="w-4 h-4" />
                    <span className="hidden xl:inline">Verbinden</span>
                  </button>

                  <button
                    type="button"
                    disabled={!selectedNode || selectedNode.parentId === null}
                    onClick={() => selectedNode && onDeleteNode(selectedNode.id)}
                    title="Knooppunt verwijderen (Delete)"
                    className="min-h-[42px] min-w-[42px] px-2 py-2 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-35 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>

                  <div className="w-px h-6 bg-slate-200 dark:bg-slate-800 mx-0.5 shrink-0" />
                </>
              )}

              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                title="Ongedaan maken (Ctrl+Z)"
                className="min-h-[42px] min-w-[42px] px-2 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 flex items-center justify-center cursor-pointer shrink-0"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                title="Opnieuw uitvoeren (Ctrl+Y)"
                className="min-h-[42px] min-w-[42px] px-2 py-2 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 flex items-center justify-center cursor-pointer shrink-0"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => toggleMenuCollapsed('actions')}
              title="Menu inklappen"
              aria-label="Actiemenu inklappen"
              className="min-h-[42px] min-w-[34px] rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Floating Menu 4: Zoom & Weergave (Movable + Collapsible) */}
      <div
        ref={(el) => {
          menuRefs.current.zoom = el;
        }}
        data-canvas-ui
        style={{
          left: computedPositions.zoom.x,
          top: computedPositions.zoom.y,
        }}
        className={`absolute z-20 flex items-center gap-1 p-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm max-w-[calc(100%-16px)] ${
          draggingMenuId === 'zoom' ? 'ring-2 ring-blue-500/40 shadow-md z-30' : ''
        }`}
      >
        <button
          type="button"
          title="Versleep zoommenu"
          aria-label="Versleep zoommenu"
          onPointerDown={(e) => handleMenuGripPointerDown('zoom', e)}
          onPointerMove={(e) => handleMenuGripPointerMove('zoom', e)}
          onPointerUp={(e) => handleMenuGripPointerUp('zoom', e)}
          onPointerCancel={(e) => handleMenuGripPointerUp('zoom', e)}
          style={{ touchAction: 'none' }}
          className="min-h-[42px] min-w-[28px] px-1 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center cursor-grab active:cursor-grabbing shrink-0"
        >
          <GripVertical className="w-4 h-4" />
        </button>

        {menuPrefs.zoom.collapsed ? (
          <button
            type="button"
            onClick={() => toggleMenuCollapsed('zoom')}
            className="min-h-[42px] px-2.5 rounded-xl text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <span>{Math.round(viewport.zoom * 100)}%</span>
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setViewport((p) => ({ ...p, zoom: Math.max(0.25, p.zoom * 0.85) }))}
              title="Uitzoomen"
              aria-label="Uitzoomen"
              className="min-h-[42px] min-w-[40px] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-1.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 min-w-[44px] text-center">
              {Math.round(viewport.zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setViewport((p) => ({ ...p, zoom: Math.min(2.4, p.zoom * 1.15) }))}
              title="Inzoomen"
              aria-label="Inzoomen"
              className="min-h-[42px] min-w-[40px] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={fitToScreen}
              title="Passend maken"
              className="min-h-[42px] px-2.5 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
              <span className="hidden md:inline">Passend</span>
            </button>
            <button
              type="button"
              onClick={() => toggleMenuCollapsed('zoom')}
              title="Menu inklappen"
              aria-label="Zoommenu inklappen"
              className="min-h-[42px] min-w-[34px] rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </>
        )}
        {hasCustomizedMenus && (
          <button
            type="button"
            onClick={resetAllMenus}
            title="Alle menu's terugzetten naar standaardpositie"
            aria-label="Alle menu's terugzetten"
            className="min-h-[42px] min-w-[38px] rounded-xl text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center justify-center cursor-pointer shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
