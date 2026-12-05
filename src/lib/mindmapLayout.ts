import type { MindMapLayout, MindNode } from '../types';

export function sanitizeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getVisibleNodes(nodes: MindNode[]): MindNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return nodes.filter((node) => {
    let curr = node.parentId ? byId.get(node.parentId) : undefined;
    while (curr) {
      if (curr.collapsed) return false;
      curr = curr.parentId ? byId.get(curr.parentId) : undefined;
    }
    return true;
  });
}

export function collectSubtreeIds(nodes: MindNode[], rootId: string): Set<string> {
  const ids = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (node.parentId && ids.has(node.parentId) && !ids.has(node.id)) {
        ids.add(node.id);
        changed = true;
      }
    }
  }
  return ids;
}

export function computeAutoLayout(nodes: MindNode[], layout: MindMapLayout): MindNode[] {
  if (layout === 'free' || nodes.length === 0) return nodes;

  const root = nodes.find((n) => n.parentId === null) || nodes[0];
  const childrenMap = new Map<string, MindNode[]>();
  for (const node of nodes) {
    if (node.parentId) {
      const list = childrenMap.get(node.parentId) || [];
      list.push(node);
      childrenMap.set(node.parentId, list);
    }
  }

  const nextPositions = new Map<string, { x: number; y: number }>();
  nextPositions.set(root.id, { x: 0, y: 0 });

  function getSubtreeWeight(id: string): number {
    const kids = childrenMap.get(id) || [];
    if (kids.length === 0) return 1;
    return kids.reduce((acc, k) => acc + getSubtreeWeight(k.id), 0);
  }

  if (layout === 'tree') {
    const VERTICAL_GAP = 104;
    const LEVEL_X = 270;

    function layoutTreeBranch(nodeId: string, depth: number, yCenter: number, direction: 1 | -1) {
      const kids = childrenMap.get(nodeId) || [];
      if (kids.length === 0) return;
      const totalWeight = kids.reduce((s, k) => s + getSubtreeWeight(k.id), 0);
      let cursorY = yCenter - ((totalWeight - 1) * VERTICAL_GAP) / 2;

      for (const kid of kids) {
        const w = getSubtreeWeight(kid.id);
        const kidCenterY = cursorY + ((w - 1) * VERTICAL_GAP) / 2;
        nextPositions.set(kid.id, { x: direction * depth * LEVEL_X, y: kidCenterY });
        layoutTreeBranch(kid.id, depth + 1, kidCenterY, direction);
        cursorY += w * VERTICAL_GAP;
      }
    }

    const topKids = childrenMap.get(root.id) || [];
    const rightKids = topKids.filter((_, idx) => idx % 2 === 0);
    const leftKids = topKids.filter((_, idx) => idx % 2 === 1);

    const placeSide = (sideKids: MindNode[], direction: 1 | -1) => {
      const totalWeight = sideKids.reduce((s, k) => s + getSubtreeWeight(k.id), 0);
      let cursorY = -((totalWeight - 1) * VERTICAL_GAP) / 2;
      for (const kid of sideKids) {
        const w = getSubtreeWeight(kid.id);
        const y = cursorY + ((w - 1) * VERTICAL_GAP) / 2;
        nextPositions.set(kid.id, { x: direction * LEVEL_X, y });
        layoutTreeBranch(kid.id, 2, y, direction);
        cursorY += w * VERTICAL_GAP;
      }
    };

    placeSide(rightKids, 1);
    placeSide(leftKids, -1);
  } else if (layout === 'timeline') {
    const topKids = childrenMap.get(root.id) || [];
    const STEP_X = 260;

    function layoutVerticalSub(nodeId: string, anchorX: number, startY: number, dirY: 1 | -1, depth: number) {
      const kids = childrenMap.get(nodeId) || [];
      let offset = 0;
      for (const kid of kids) {
        const y = startY + dirY * (95 + offset * 85);
        const x = anchorX + depth * 35;
        nextPositions.set(kid.id, { x, y });
        layoutVerticalSub(kid.id, x, y, dirY, depth + 1);
        offset += getSubtreeWeight(kid.id);
      }
    }

    topKids.forEach((kid, idx) => {
      const x = (idx + 1) * STEP_X;
      const dirY: 1 | -1 = idx % 2 === 0 ? -1 : 1;
      const y = dirY * 120;
      nextPositions.set(kid.id, { x, y });
      layoutVerticalSub(kid.id, x, y, dirY, 1);
    });
  } else {
    // Radial layout
    const topKids = childrenMap.get(root.id) || [];
    const totalWeight = Math.max(
      1,
      topKids.reduce((s, k) => s + getSubtreeWeight(k.id), 0)
    );

    function layoutRadialBranch(
      nodeId: string,
      angleStart: number,
      angleEnd: number,
      radius: number
    ) {
      const kids = childrenMap.get(nodeId) || [];
      if (kids.length === 0) return;
      const branchWeight = Math.max(
        1,
        kids.reduce((s, k) => s + getSubtreeWeight(k.id), 0)
      );
      let cursor = angleStart;
      for (const kid of kids) {
        const w = getSubtreeWeight(kid.id);
        const span = ((angleEnd - angleStart) * w) / branchWeight;
        const midAngle = cursor + span / 2;
        nextPositions.set(kid.id, {
          x: Math.round(Math.cos(midAngle) * radius),
          y: Math.round(Math.sin(midAngle) * radius),
        });
        layoutRadialBranch(kid.id, cursor, cursor + span, radius + 230);
        cursor += span;
      }
    }

    let angleCursor = -Math.PI / 2;
    for (const kid of topKids) {
      const w = getSubtreeWeight(kid.id);
      const span = (2 * Math.PI * w) / totalWeight;
      const mid = angleCursor + span / 2;
      const r1 = 275;
      nextPositions.set(kid.id, {
        x: Math.round(Math.cos(mid) * r1),
        y: Math.round(Math.sin(mid) * r1),
      });
      layoutRadialBranch(kid.id, angleCursor, angleCursor + span, r1 + 240);
      angleCursor += span;
    }
  }

  return nodes.map((n) => {
    const pos = nextPositions.get(n.id);
    return pos ? { ...n, x: pos.x, y: pos.y } : n;
  });
}

export function getNodesBounds(nodes: MindNode[]) {
  if (nodes.length === 0) {
    return { minX: -200, minY: -150, maxX: 200, maxY: 150, width: 400, height: 300 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x - 130);
    maxX = Math.max(maxX, n.x + 130);
    minY = Math.min(minY, n.y - 60);
    maxY = Math.max(maxY, n.y + 60);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(400, maxX - minX),
    height: Math.max(300, maxY - minY),
  };
}
