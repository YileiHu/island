import { bounds, containsCard } from "./geometry";
import {
  cloneCanvas,
  newCanvasId,
  newEdgeId,
  newGroupId,
  type CanvasDoc,
  type CanvasEdge,
  type CanvasGroup,
  type CanvasNode,
  type TextNode,
} from "./model";

export type CanvasNodePatch = Partial<
  Pick<
    TextNode,
    "text" | "notes" | "color" | "align" | "valign" | "fontSize" | "bold" | "x" | "y" | "width" | "height" | "manualMinHeight"
  >
> & { caption?: string };

export function findNode(doc: CanvasDoc, id: string): CanvasNode | undefined {
  return doc.nodes.find((node) => node.id === id);
}

export function findEdge(doc: CanvasDoc, id: string): CanvasEdge | undefined {
  return doc.edges.find((edge) => edge.id === id);
}

export function findGroup(doc: CanvasDoc, id: string): CanvasGroup | undefined {
  return doc.groups.find((group) => group.id === id);
}

export function addNode(doc: CanvasDoc, node: CanvasNode): CanvasDoc {
  const next = cloneCanvas(doc);
  next.nodes.push(node);
  return next;
}

export function updateNode(doc: CanvasDoc, id: string, patch: CanvasNodePatch): CanvasDoc {
  const next = cloneCanvas(doc);
  const node = findNode(next, id);
  if (!node || "target" in patch) return doc;
  Object.assign(node, patch);
  return next;
}

export type NodeMove = { id: string; x: number; y: number };

export function updateNodes(doc: CanvasDoc, patches: NodeMove[]): CanvasDoc {
  if (patches.length === 0) return doc;
  const next = cloneCanvas(doc);
  let changed = false;
  for (const patch of patches) {
    const node = findNode(next, patch.id);
    if (!node) continue;
    if (node.x !== patch.x || node.y !== patch.y) {
      node.x = patch.x;
      node.y = patch.y;
      changed = true;
    }
  }
  return changed ? next : doc;
}

export type CanvasFragment = Pick<CanvasDoc, "nodes" | "groups" | "edges">;

export function copySelection(doc: CanvasDoc, ids: ReadonlySet<string>): CanvasFragment | null {
  if (!ids.size) return null;
  const groups = doc.groups.filter(group => ids.has(group.id));
  const carrying = groups.filter(group => group.moveContents);
  const nodes = doc.nodes.filter(node => ids.has(node.id) || carrying.some(group => containsCard(group, node)));
  if (!nodes.length && !groups.length) return null;
  const included = new Set(nodes.map(node => node.id));
  const edges = doc.edges.filter(edge => included.has(edge.source) && included.has(edge.target));
  return structuredClone({ nodes, groups, edges });
}

// No anchor means Duplicate. A paste instead centers the entire fragment as a unit.
export function insertFragment(doc: CanvasDoc, fragment: CanvasFragment, anchor?: { x: number; y: number }) {
  const { nodes, groups, edges } = structuredClone(fragment);
  const box = bounds([...nodes, ...groups]);
  const dx = anchor ? Math.round(anchor.x - (box.minX + box.maxX) / 2) : 24;
  const dy = anchor ? Math.round(anchor.y - (box.minY + box.maxY) / 2) : 24;
  const ids = new Map(nodes.map(node => [node.id, newCanvasId()]));
  const next = cloneCanvas(doc);
  for (const node of nodes) {
    next.nodes.push({ ...node, id: ids.get(node.id)!, x: node.x + dx, y: node.y + dy });
  }
  for (const group of groups) {
    const id = newGroupId();
    ids.set(group.id, id);
    next.groups.push({ ...group, id, x: group.x + dx, y: group.y + dy });
  }
  for (const edge of edges) {
    next.edges.push({ ...edge, id: newEdgeId(), source: ids.get(edge.source)!, target: ids.get(edge.target)! });
  }
  return { doc: next, ids: new Set(ids.values()) };
}

export function removeNodes(doc: CanvasDoc, ids: Set<string>): CanvasDoc {
  if (ids.size === 0) return doc;
  const remaining = doc.nodes.filter((node) => !ids.has(node.id));
  if (remaining.length === doc.nodes.length) return doc;
  const remainingIds = new Set(remaining.map((node) => node.id));
  return {
    ...cloneCanvas(doc),
    nodes: remaining.map((node) => ({
      ...node,
    })),
    edges: doc.edges
      .filter((edge) => remainingIds.has(edge.source) && remainingIds.has(edge.target))
      .map((edge) => ({ ...edge })),
  };
}

export function addGroup(doc: CanvasDoc, group: CanvasGroup): CanvasDoc {
  const next = cloneCanvas(doc);
  next.groups.push(group);
  return next;
}

export type CanvasGroupPatch = Partial<
  Pick<CanvasGroup, "name" | "color" | "moveContents" | "locked" | "x" | "y" | "width" | "height">
>;

export function updateGroup(doc: CanvasDoc, id: string, patch: CanvasGroupPatch): CanvasDoc {
  const next = cloneCanvas(doc);
  const group = findGroup(next, id);
  if (!group) return doc;
  Object.assign(group, patch);
  return next;
}

export function updateGroups(doc: CanvasDoc, moves: NodeMove[]): CanvasDoc {
  if (moves.length === 0) return doc;
  const next = cloneCanvas(doc);
  let changed = false;
  for (const move of moves) {
    const group = findGroup(next, move.id);
    if (!group) continue;
    if (group.x !== move.x || group.y !== move.y) {
      group.x = move.x;
      group.y = move.y;
      changed = true;
    }
  }
  return changed ? next : doc;
}

export function removeGroups(doc: CanvasDoc, ids: Set<string>): CanvasDoc {
  if (ids.size === 0) return doc;
  const groups = doc.groups.filter((group) => !ids.has(group.id));
  if (groups.length === doc.groups.length) return doc;
  return { ...cloneCanvas(doc), groups };
}

export function addEdge(doc: CanvasDoc, edge: CanvasEdge): CanvasDoc {
  const next = cloneCanvas(doc);
  next.edges.push(edge);
  return next;
}

export type CanvasEdgePatch = Partial<
  Pick<
    CanvasEdge,
    "arc" | "avoidNodes" | "bends" | "pathType" | "sourceEnd" | "targetEnd" | "color" | "sourceHandle" | "targetHandle" | "label" | "labelPosition" | "strokeWidth" | "lineStyle"
  >
>;

export function updateEdge(doc: CanvasDoc, id: string, patch: CanvasEdgePatch): CanvasDoc {
  const next = cloneCanvas(doc);
  const edge = findEdge(next, id);
  if (!edge) return doc;
  Object.assign(edge, patch);
  return next;
}

export function removeEdges(doc: CanvasDoc, ids: Set<string>): CanvasDoc {
  if (ids.size === 0) return doc;
  const edges = doc.edges.filter((edge) => !ids.has(edge.id));
  if (edges.length === doc.edges.length) return doc;
  return { ...cloneCanvas(doc), edges };
}

export function hasConnection(
  doc: CanvasDoc,
  source: string,
  target: string,
  sourceHandle: string,
  targetHandle: string,
): boolean {
  return doc.edges.some((edge) =>
    edge.source === source
    && edge.target === target
    && edge.sourceHandle === sourceHandle
    && edge.targetHandle === targetHandle);
}
