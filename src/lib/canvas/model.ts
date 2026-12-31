import { parseObjectUri } from "../../shared/objectUri";

export const CANVAS_VERSION = 3;

export const NODE_WIDTH = 220;
export const NODE_HEIGHT = 88;
export const MIN_NODE_WIDTH = 120;
export const MIN_NODE_HEIGHT = 44;
export const MAX_NODE_WIDTH = 1200;
export const MAX_NODE_HEIGHT = 1200;

export const TEXT_ALIGNS = ["left", "center", "right"] as const;
export type CanvasTextAlign = (typeof TEXT_ALIGNS)[number];

export const TEXT_VALIGNS = ["top", "middle", "bottom"] as const;
export type CanvasVerticalAlign = (typeof TEXT_VALIGNS)[number];

export const DEFAULT_FONT_SIZE = 14;
export const MIN_FONT_SIZE = 10;
export const MAX_FONT_SIZE = 48;

export const DEFAULT_GROUP_WIDTH = 420;
export const DEFAULT_GROUP_HEIGHT = 280;
export const MIN_GROUP_WIDTH = 160;
export const MIN_GROUP_HEIGHT = 100;
export const MAX_GROUP_WIDTH = 6000;
export const MAX_GROUP_HEIGHT = 6000;

export const DEFAULT_EDGE_LABEL_POSITION = 0.5;
export const MIN_EDGE_LABEL_POSITION = 0.05;
export const MAX_EDGE_LABEL_POSITION = 0.95;

export const EDGE_WIDTHS = [1.5, 2.5, 4] as const;
export type CanvasEdgeWidth = (typeof EDGE_WIDTHS)[number];
export const DEFAULT_EDGE_WIDTH: CanvasEdgeWidth = 1.5;
export const MIN_EDGE_WIDTH = 1;
export const MAX_EDGE_WIDTH = 8;

export const LINE_STYLES = ["solid", "dashed", "dotted", "dashDot"] as const;
export type CanvasLineStyle = (typeof LINE_STYLES)[number];
export const DEFAULT_LINE_STYLE: CanvasLineStyle = "solid";

export type CanvasTarget = { kind: "object"; uri: string; title: string };

interface NodeBase {
  id: string;
  notes: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextNode extends NodeBase {
  kind: "text";
  text: string;
  align: CanvasTextAlign;
  valign: CanvasVerticalAlign;
  fontSize: number;
  bold: boolean;
  manualMinHeight: number | null;
}

export interface ObjectNode extends NodeBase {
  kind: "object";
  readonly target: CanvasTarget;
  display: "preview";
  /** Only a resized gallery photo owns its bounds. Other object sizes are measured. */
  photoSized?: true;
  caption: string;
}

export interface ImageNode extends NodeBase {
  kind: "image";
  target: null;
  src: string;
  caption: string;
}

export type CanvasNode = TextNode | ObjectNode | ImageNode;


export function isBoardImage(src: string) {
  return /^attachments\/[\w-]+\.(png|jpg|jpeg|gif|webp|svg|bmp|avif|ico)$/i.test(src);
}

export interface CanvasGroup {
  id: string;
  name: string;
  color: string;
  moveContents: boolean;
  locked: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const EDGE_PATHS = ["straight", "step", "rounded", "bezier", "arc"] as const;
export const DEFAULT_ARC = 0.2;
export const MAX_EDGE_BENDS = 128;
export type Bend = { x: number; y: number };
export function isStep(path: CanvasEdgeStyle["pathType"]) {
  return path === "step" || path === "rounded";
}
export const EDGE_ENDS = ["none", "triangle", "hollowTriangle", "arrow", "circle", "hollowCircle", "diamond", "hollowDiamond", "bar"] as const;
export type EdgeEnd = (typeof EDGE_ENDS)[number];
export interface CanvasEdgeStyle {
  arc: number;
  avoidNodes: boolean;
  pathType: (typeof EDGE_PATHS)[number];
  sourceEnd: EdgeEnd;
  targetEnd: EdgeEnd;
  color?: string;
  strokeWidth: number;
  lineStyle: CanvasLineStyle;
}

export interface CanvasEdge extends CanvasEdgeStyle {
  bends?: Bend[];
  id: string;
  source: string;
  target: string;
  sourceHandle: string;
  targetHandle: string;
  label: string;
  labelPosition: number;
}

export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

export interface CanvasDoc {
  version: typeof CANVAS_VERSION;
  kind: "canvas";
  viewport: CanvasViewport;
  nodes: CanvasNode[];
  groups: CanvasGroup[];
  edges: CanvasEdge[];
  ink: unknown[];
}

export interface ParseResult {
  unsupported?: boolean;
  doc: CanvasDoc;
  corrupt: boolean;
}

export function newCanvasId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return `n_${cryptoApi.randomUUID().slice(0, 8)}`;
  }
  return `n_${Math.random().toString(36).slice(2, 10)}`;
}

export function newEdgeId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return `e_${cryptoApi.randomUUID().slice(0, 8)}`;
  }
  return `e_${Math.random().toString(36).slice(2, 10)}`;
}

export function newGroupId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return `g_${cryptoApi.randomUUID().slice(0, 8)}`;
  }
  return `g_${Math.random().toString(36).slice(2, 10)}`;
}

export function createGroup(patch: Partial<CanvasGroup> = {}): CanvasGroup {
  return {
    id: newGroupId(),
    name: "",
    color: "",
    moveContents: true,
    locked: false,
    x: 0,
    y: 0,
    width: DEFAULT_GROUP_WIDTH,
    height: DEFAULT_GROUP_HEIGHT,
    ...patch,
  };
}

export function createNode(patch: Partial<TextNode> = {}): TextNode {
  return {
    kind: "text",
    id: newCanvasId(),
    text: "",
    notes: "",
    color: "",
    align: "left",
    valign: "top",
    fontSize: DEFAULT_FONT_SIZE,
    bold: false,
    x: 0,
    y: 0,
    width: MIN_NODE_WIDTH,
    height: MIN_NODE_HEIGHT,
    manualMinHeight: patch.width != null || patch.height != null ? patch.height ?? MIN_NODE_HEIGHT : null,
    ...patch,
  };
}

export function createCanvasDoc(): CanvasDoc {
  return {
    version: CANVAS_VERSION,
    kind: "canvas",
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [],
    groups: [],
    edges: [],
    ink: [],
  };
}

export function cloneCanvas(doc: CanvasDoc): CanvasDoc {
  return {
    ...doc,
    viewport: { ...doc.viewport },
    nodes: doc.nodes.map(node => ({ ...node })),
    groups: doc.groups.map((group) => ({ ...group })),
    edges: doc.edges.map((edge) => ({ ...edge, bends: edge.bends?.map((point) => ({ ...point })) })),
    ink: doc.ink.map((item) => (item && typeof item === "object" ? { ...(item as object) } : item)),
  };
}

export function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function stringOr(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampWidth(value: unknown, fallback = NODE_WIDTH): number {
  return clamp(numberOr(value, fallback), MIN_NODE_WIDTH, MAX_NODE_WIDTH);
}

export function clampHeight(value: unknown, fallback = NODE_HEIGHT): number {
  return clamp(numberOr(value, fallback), MIN_NODE_HEIGHT, MAX_NODE_HEIGHT);
}

export function sanitizeAlign(value: unknown): CanvasTextAlign {
  return (TEXT_ALIGNS as readonly unknown[]).includes(value) ? value as CanvasTextAlign : "left";
}

export function sanitizeVAlign(value: unknown): CanvasVerticalAlign {
  return (TEXT_VALIGNS as readonly unknown[]).includes(value) ? value as CanvasVerticalAlign : "top";
}

export function clampFontSize(value: unknown, fallback = DEFAULT_FONT_SIZE): number {
  return clamp(numberOr(value, fallback), MIN_FONT_SIZE, MAX_FONT_SIZE);
}

export function clampGroupWidth(value: unknown, fallback = DEFAULT_GROUP_WIDTH): number {
  return clamp(numberOr(value, fallback), MIN_GROUP_WIDTH, MAX_GROUP_WIDTH);
}

export function clampGroupHeight(value: unknown, fallback = DEFAULT_GROUP_HEIGHT): number {
  return clamp(numberOr(value, fallback), MIN_GROUP_HEIGHT, MAX_GROUP_HEIGHT);
}

export function sanitizeLabelPosition(value: unknown): number {
  return clamp(
    numberOr(value, DEFAULT_EDGE_LABEL_POSITION),
    MIN_EDGE_LABEL_POSITION,
    MAX_EDGE_LABEL_POSITION,
  );
}

export function sanitizeEdgeWidth(value: unknown): number {
  return clamp(numberOr(value, DEFAULT_EDGE_WIDTH), MIN_EDGE_WIDTH, MAX_EDGE_WIDTH);
}

export function sanitizeLineStyle(value: unknown): CanvasLineStyle {
  return (LINE_STYLES as readonly unknown[]).includes(value) ? value as CanvasLineStyle : DEFAULT_LINE_STYLE;
}

export function normalizeEdgeStyle(value: unknown): CanvasEdgeStyle {
  const style = (value && typeof value === "object" ? value : {}) as Partial<CanvasEdgeStyle>;
  return {
    arc: clamp(numberOr(style.arc, DEFAULT_ARC), -1, 1),
    avoidNodes: style.avoidNodes === true,
    pathType: EDGE_PATHS.find((item) => item === style.pathType) ?? "bezier",
    sourceEnd: EDGE_ENDS.find((item) => item === style.sourceEnd) ?? "none",
    targetEnd: EDGE_ENDS.find((item) => item === style.targetEnd) ?? "triangle",
    color: stringOr(style.color),
    strokeWidth: sanitizeEdgeWidth(style.strokeWidth),
    lineStyle: sanitizeLineStyle(style.lineStyle),
  };
}

export function sanitizeViewport(value: unknown): CanvasViewport {
  const viewport = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    x: numberOr(viewport.x, 0),
    y: numberOr(viewport.y, 0),
    zoom: clamp(numberOr(viewport.zoom, 1), 0.2, 2.5),
  };
}

export function sanitizeTarget(value: unknown): CanvasTarget | null {
  if (!value || typeof value !== "object") return null;
  const target = value as Record<string, unknown>;
  const title = stringOr(target.title);
  if (target.kind === "object") {
    const uri = stringOr(target.uri);
    return parseObjectUri(uri) ? { kind: "object", uri, title } : null;
  }
  return null;
}

function sanitizeNode(value: unknown, seen: Set<string>): CanvasNode | null {
  if (!value || typeof value !== "object") return null;
  const node = value as Record<string, unknown>;
  const height = clampHeight(node.height);
  let id = stringOr(node.id);
  if (!id || seen.has(id)) id = newCanvasId();
  seen.add(id);
  const base = {
    id, height, width: clampWidth(node.width),
    x: numberOr(node.x, 0), y: numberOr(node.y, 0),
    notes: stringOr(node.notes), color: stringOr(node.color),
  };
  const caption = stringOr(node.caption);
  if (node.kind === "object") {
    const target = sanitizeTarget(node.target);
    if (!target || (node.display !== "preview" && node.display !== "card")) return null;
    const fixed = node.photoSized === true && parseObjectUri(target.uri)?.kind === "media";
    return { ...base, kind: "object", target, caption, display: "preview", ...(fixed && { photoSized: true as const }) };
  }
  if (node.kind === "image") {
    if (node.target != null || typeof node.src !== "string" || !isBoardImage(node.src)) return null;
    return { ...base, kind: "image", target: null, caption, src: node.src };
  }
  if (node.kind !== "text" || node.target != null) return null;
  return {
    ...base, kind: "text", text: stringOr(node.text),
    align: sanitizeAlign(node.align),
    valign: sanitizeVAlign(node.valign),
    fontSize: clampFontSize(node.fontSize),
    bold: node.bold === true,
    manualMinHeight: node.manualMinHeight === null ? null : Math.min(height, clampHeight(node.manualMinHeight, height)),
  };
}

function sanitizeGroup(value: unknown, seenIds: Set<string>): CanvasGroup | null {
  if (!value || typeof value !== "object") return null;
  const group = value as Record<string, unknown>;
  let id = stringOr(group.id);
  if (!id || seenIds.has(id)) id = newGroupId();
  seenIds.add(id);
  return {
    id,
    name: stringOr(group.name).slice(0, 80),
    color: stringOr(group.color),
    moveContents: group.moveContents !== false,
    locked: group.locked === true,
    x: numberOr(group.x, 0),
    y: numberOr(group.y, 0),
    width: clampGroupWidth(group.width),
    height: clampGroupHeight(group.height),
  };
}

function sanitizeEdge(
  value: unknown,
  nodeIds: Set<string>,
  seenIds: Set<string>,
  seenKeys: Set<string>,
): CanvasEdge | null {
  if (!value || typeof value !== "object") return null;
  const edge = value as Record<string, unknown>;
  const source = stringOr(edge.source);
  const target = stringOr(edge.target);
  if (!source || !target || source === target) return null;
  if (!nodeIds.has(source) || !nodeIds.has(target)) return null;
  const { sourceHandle, targetHandle } = edge;
  if (typeof sourceHandle !== "string" || !sourceHandle || typeof targetHandle !== "string" || !targetHandle) return null;
  const key = `${source}|${target}|${sourceHandle}|${targetHandle}`;
  if (seenKeys.has(key)) return null;
  seenKeys.add(key);
  let id = stringOr(edge.id);
  if (!id || seenIds.has(id)) id = newEdgeId();
  seenIds.add(id);
  return {
    id,
    source,
    target,
    sourceHandle,
    targetHandle,
    ...normalizeEdgeStyle(edge),
    bends: Array.isArray(edge.bends) && edge.bends.length > 0 && edge.bends.length <= MAX_EDGE_BENDS
      && edge.bends.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
      ? edge.bends.map(({ x, y }) => ({ x, y })) : undefined,
    label: stringOr(edge.label),
    labelPosition: sanitizeLabelPosition(edge.labelPosition),
  };
}

function parseV3(obj: Record<string, unknown>): CanvasDoc | null {
  const seenIds = new Set<string>();
  const rawNodes = Array.isArray(obj.nodes) ? obj.nodes : [];
  const nodes = rawNodes
    .map((item) => sanitizeNode(item, seenIds))
    .filter((node): node is CanvasNode => node !== null);
  if (nodes.length !== rawNodes.length) return null;
  const nodeIds = new Set(nodes.map((node) => node.id));
  const groupSeen = new Set(nodeIds);
  const rawGroups = Array.isArray(obj.groups) ? obj.groups : [];
  const groups = rawGroups
    .map((item) => sanitizeGroup(item, groupSeen))
    .filter((group): group is CanvasGroup => group !== null);
  const edgeIds = new Set<string>();
  const edgeKeys = new Set<string>();
  const rawEdges = Array.isArray(obj.edges) ? obj.edges : [];
  const edges = rawEdges
    .map((item) => sanitizeEdge(item, nodeIds, edgeIds, edgeKeys))
    .filter((edge): edge is CanvasEdge => edge !== null);
  if (edges.length !== rawEdges.length) return null;
  return {
    version: CANVAS_VERSION,
    kind: "canvas",
    viewport: sanitizeViewport(obj.viewport),
    nodes,
    groups,
    edges,
    ink: Array.isArray(obj.ink) ? obj.ink : [],
  };
}

export function parseCanvas(json: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { doc: createCanvasDoc(), corrupt: true };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { doc: createCanvasDoc(), corrupt: true };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.kind === "canvas" && typeof obj.version === "number" && obj.version !== CANVAS_VERSION) {
    return { doc: createCanvasDoc(), corrupt: true, unsupported: true };
  }
  if (obj.version !== CANVAS_VERSION || obj.kind !== "canvas" || !Array.isArray(obj.nodes)) {
    return { doc: createCanvasDoc(), corrupt: true };
  }
  const doc = parseV3(obj);
  return doc ? { doc, corrupt: false } : { doc: createCanvasDoc(), corrupt: true };
}

export function serializeCanvas(doc: CanvasDoc): string {
  return JSON.stringify(
    {
      version: CANVAS_VERSION,
      kind: "canvas",
      viewport: {
        x: doc.viewport.x,
        y: doc.viewport.y,
        zoom: doc.viewport.zoom,
      },
      nodes: doc.nodes,
      groups: doc.groups.map((group) => ({
        id: group.id,
        name: group.name,
        color: group.color,
        moveContents: group.moveContents,
        locked: group.locked,
        x: group.x,
        y: group.y,
        width: group.width,
        height: group.height,
      })),
      edges: doc.edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle,
        targetHandle: edge.targetHandle,
        ...normalizeEdgeStyle(edge),
        bends: edge.bends,
        label: edge.label,
        labelPosition: edge.labelPosition,
      })),
      ink: doc.ink,
    },
    null,
    2,
  );
}
