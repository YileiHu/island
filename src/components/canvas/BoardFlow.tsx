import CanvasGridControls from "./CanvasGridControls";
import type { ElementSize } from "../useElementSize";
import { useObjectActions } from "../../lib/useObjectActions";
import { draggedObject } from "../../lib/objectLinks";
import { normalizePath } from "../../lib/paths";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  ViewportPortal,
  applyNodeChanges,
  useReactFlow,
  useStore,
  ConnectionMode,
  type Connection,
  type Edge,
  type EdgeChange,
  type EdgeTypes,
  type NodeChange,
  type NodeTypes,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { CanvasBackground, CanvasPreset } from "../../shared/settings";
import { useSettings } from "../../lib/settings";
import { motionDurationMs } from "../../lib/motion";
import { containsCard } from "../../lib/canvas/geometry";
import type { CanvasEdgePatch } from "../../lib/canvas/graph";
import { PRESET_MIME } from "../../lib/canvas/presets";
import {
  DEFAULT_GROUP_HEIGHT,
  DEFAULT_GROUP_WIDTH,
  type CanvasDoc,
  type CanvasNode,
  type CanvasViewport,
} from "../../lib/canvas/model";
import BoardNode, { boardNodeDimensions, type BoardFlowNode, type NodeBounds } from "./nodes/BoardNode";
import GroupNode, { type GroupFlowNode } from "./nodes/GroupNode";
import ArrowEdge, { ConnectionPreview, type ArrowFlowEdge } from "./edges/ArrowEdge";

const nodeTypes = { board: BoardNode, frame: GroupNode } satisfies NodeTypes;

type CanvasFlowNode = BoardFlowNode | GroupFlowNode;
const edgeTypes = { arrow: ArrowEdge } satisfies EdgeTypes;

const BG_VARIANT: Record<Exclude<CanvasBackground, "none">, BackgroundVariant> = {
  dots: BackgroundVariant.Dots,
  lines: BackgroundVariant.Lines,
  cross: BackgroundVariant.Cross,
};

// Subscribe only this overlay to live zoom, keeping nodes out of the pan loop.
function BoardBackdrop({ grid }: { grid: number }) {
  const zoom = useStore((state) => state.transform[2]);
  const { values } = useSettings();
  const kind = values.canvas_background;
  // Thin the visible pattern in powers of two, still aligned to the snap grid.
  const stride = 2 ** Math.max(0, Math.ceil(Math.log2(12 / (grid * zoom))));
  return (
    <>
      {kind !== "none" && (
        <Background
          variant={BG_VARIANT[kind]}
          gap={grid * stride}
          size={kind === "cross" ? 5 : Math.min(2, 1.15 / zoom)}
          lineWidth={0.8}
          color={kind === "lines" ? "rgb(var(--c-strong) / 0.26)" : "rgb(var(--c-strong) / 0.64)"}
        />
      )}
    </>
  );
}

export interface FocusRequest {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  nonce: number;
}

export interface BoardInsertPosition {
  x: number;
  y: number;
}

interface Props {
  pastePointRef: React.Ref<() => BoardInsertPosition | null>;
  doc: CanvasDoc;
  onMeasureObjects: (sizes: ReadonlyMap<string, ElementSize>) => void;
  selectedIds: Set<string>;
  selectedEdgeIds: Set<string>;
  editingId: string | null;
  preview: CanvasNode | null;
  onPreviewText: (node: CanvasNode, text: string) => void;
  placeholder: string;
  focusRequest: FocusRequest | null;
  fitSignal: number;
  insertSignal: number;
  showMiniMap: boolean;
  tool: "select" | "pan" | "text" | "frame";
  onFit: () => void;
  onGridPreview: (value: number | null) => void;
  gridPreview: number | null;
  groupPlaceholder: string;
  onCreateGroup: (bounds: NodeBounds) => void;
  onRenameGroup: (id: string) => void;
  onSelectionChange: (nodeIds: string[], edgeIds: string[]) => void;
  onFocusItem: () => void;
  onOpenNotes: (id: string) => void;
  onStartEdit: (id: string) => void;
  onCommitText: (id: string, text: string) => void;
  onCancelEdit: () => void;
  onOpenTarget: (id: string) => void;
  onMoveMany: (moves: { id: string; x: number; y: number }[]) => void;
  onResizeEnd: (id: string, bounds: NodeBounds) => void;
  onConnect: (connection: Connection) => void;
  onPatchEdge: (id: string, patch: CanvasEdgePatch) => void;
  onMoveEdgeLabel: (id: string, position: number) => void;
  onNodeContextMenu: (id: string, event: React.MouseEvent) => void;
  onEdgeContextMenu: (id: string, event: React.MouseEvent) => void;
  onPaneContextMenu: (event: React.MouseEvent, position: BoardInsertPosition) => void;
  onInsertAt: (position: BoardInsertPosition) => void;
  canvasPath: string;
  onDropTarget: (target: import("../../lib/canvas/model").CanvasTarget, position: BoardInsertPosition) => void;
  onImages: (position: BoardInsertPosition, files: File[]) => void;
  onDropPreset: (preset: CanvasPreset, position: BoardInsertPosition) => void;
  onViewportChange: (viewport: CanvasViewport) => void;
}

interface Handlers extends Pick<Props, "onPatchEdge" | "canvasPath" | "onDropTarget" | "onDropPreset" | "onImages"> {
  onSelectionChange: (nodeIds: string[], edgeIds: string[]) => void;
  onRenameGroup: (id: string) => void;
  onFocusItem: () => void;
  onOpenNotes: (id: string) => void;
  onStartEdit: (id: string) => void;
  onCommitText: (id: string, text: string) => void;
  onCancelEdit: () => void;
  onOpenTarget: (id: string) => void;
  onMoveMany: (moves: { id: string; x: number; y: number }[]) => void;
  onResizeEnd: (id: string, bounds: NodeBounds) => void;
  onConnect: (connection: Connection) => void;
  onMoveEdgeLabel: (id: string, position: number) => void;
  onNodeContextMenu: (id: string, event: React.MouseEvent) => void;
  onEdgeContextMenu: (id: string, event: React.MouseEvent) => void;
  onPaneContextMenu: (event: React.MouseEvent, position: BoardInsertPosition) => void;
  onInsertAt: (position: BoardInsertPosition) => void;
  onViewportChange: (viewport: CanvasViewport) => void;
}

function FlowInner({
  pastePointRef,
  doc,
  onMeasureObjects,
  selectedIds,
  selectedEdgeIds,
  editingId,
  preview,
  onPreviewText,
  placeholder,
  focusRequest,
  fitSignal,
  insertSignal,
  showMiniMap,
  gridPreview,
  groupPlaceholder,
  tool, onFit, onGridPreview,
  onCreateGroup,
  onRenameGroup,
  onSelectionChange,
  onFocusItem,
  onOpenNotes,
  onStartEdit,
  onCommitText,
  onCancelEdit,
  onOpenTarget,
  onMoveMany,
  onResizeEnd,
  onConnect,
  onPatchEdge, onMoveEdgeLabel,
  onNodeContextMenu,
  onEdgeContextMenu,
  onPaneContextMenu,
  onInsertAt,
  canvasPath, onDropTarget, onDropPreset, onImages,
  onViewportChange,
}: Props) {
  const { values } = useSettings();
  const drawGroupMode = tool === "frame";
  const pan = tool === "pan";
  const wide = useStore(state => state.width >= 510);
  const { fitView, setCenter, setViewport, getNodes, screenToFlowPosition } = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<BoardInsertPosition | null>(null);
  useImperativeHandle(pastePointRef, () => () => {
    const point = pointer.current;
    return point ? screenToFlowPosition(point) : null;
  }, [screenToFlowPosition]);
  const docRef = useRef(doc);
  docRef.current = doc;

  const handlers = useRef<Handlers>({
    onSelectionChange,
    onRenameGroup,
    onFocusItem,
    onOpenNotes,
    onStartEdit,
    onCommitText,
    onCancelEdit,
    onOpenTarget,
    onMoveMany,
    onResizeEnd,
    onConnect,
    onPatchEdge, onMoveEdgeLabel,
    onNodeContextMenu,
    onEdgeContextMenu,
    onPaneContextMenu,
    onInsertAt,
    canvasPath, onDropTarget, onDropPreset, onImages,
    onViewportChange,
  });
  handlers.current = {
    onSelectionChange,
    onRenameGroup,
    onFocusItem,
    onOpenNotes,
    onStartEdit,
    onCommitText,
    onCancelEdit,
    onOpenTarget,
    onMoveMany,
    onResizeEnd,
    onConnect,
    onPatchEdge, onMoveEdgeLabel,
    onNodeContextMenu,
    onEdgeContextMenu,
    onPaneContextMenu,
    onInsertAt,
    canvasPath, onDropTarget, onDropPreset, onImages,
    onViewportChange,
  };

  // During a drag React Flow owns the live positions; the committed doc wins on
  // stop. Selection is controlled so document rebuilds do not clear it.
  const baseNodes = useMemo<CanvasFlowNode[]>(() => {
    const groupNodes: GroupFlowNode[] = doc.groups.map((group) => ({
      id: group.id,
      type: "frame",
      position: { x: group.x, y: group.y },
      selected: selectedIds.has(group.id),
      style: { width: group.width, height: group.height },
      measured: { width: group.width, height: group.height },
      // Frames sit behind cards and edges; manual z-index mode keeps a selected
      // frame from being elevated over its contents.
      zIndex: -1,
      connectable: false,
      draggable: !group.locked,
      data: {
        group,
        placeholder: groupPlaceholder,
        resizable: selectedIds.size === 1 && selectedIds.has(group.id) && !group.locked,
        onRename: () => handlers.current.onRenameGroup(group.id),
        onResizeEnd: (bounds: NodeBounds) => handlers.current.onResizeEnd(group.id, bounds),
        onInsertCardAt: (position: { x: number; y: number }) => handlers.current.onInsertAt(position),
      },
    }));
    const cardNodes: BoardFlowNode[] = doc.nodes.map((node) => ({
      id: node.id,
      type: "board",
      position: { x: node.x, y: node.y },
      selected: selectedIds.has(node.id),
      ...boardNodeDimensions(node),
      data: {
        node,
        editing: node.id === editingId,
        onPreviewText,
        resizable: selectedIds.size === 1 && selectedIds.has(node.id) && node.id !== editingId,
        placeholder,
        onOpenNotes: () => handlers.current.onOpenNotes(node.id),
        onStartEdit: () => handlers.current.onStartEdit(node.id),
        onCommitText: (text: string) => handlers.current.onCommitText(node.id, text),
        onCancelEdit: () => handlers.current.onCancelEdit(),
        onOpenTarget: () => handlers.current.onOpenTarget(node.id),
        onResizeEnd: (bounds: NodeBounds) => handlers.current.onResizeEnd(node.id, bounds),
      },
    }));
    return [...groupNodes, ...cardNodes];
  }, [doc, selectedIds, editingId, placeholder, groupPlaceholder, onPreviewText]);

  const baseEdges = useMemo<ArrowFlowEdge[]>(() => {
    return doc.edges.map((edge) => {
      const selected = selectedEdgeIds.has(edge.id);
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle,
        targetHandle: edge.targetHandle,
        type: "arrow",
        selected,
        data: {
          edge,
          onRoute: (patch) => handlers.current.onPatchEdge(edge.id, patch),
          onMove: (position: number) => handlers.current.onMoveEdgeLabel(edge.id, position),
          onSelect: () => {
            handlers.current.onFocusItem();
            handlers.current.onSelectionChange([], [edge.id]);
          },
          onContextMenu: (event: React.MouseEvent) => {
            handlers.current.onEdgeContextMenu(edge.id, event);
          },
        },
      };
    });
  }, [doc, selectedEdgeIds]);

  const [nodes, setNodes] = useState<CanvasFlowNode[]>(baseNodes);
  const visibleNodes = useMemo(() => {
    if (!preview) return nodes;
    // A caption sits outside the node. Keep the live image size and the
    // object's intrinsic width, even if its preview finishes loading mid-edit.
    const size = preview.kind === "text" ? { width: preview.width, height: preview.height } : undefined;
    return nodes.map(node => {
      if (node.type !== "board" || node.id !== preview.id) return node;
      return {
        ...node,
        style: size ?? node.style,
        measured: size ?? node.measured,
        data: node.data.editing ? node.data : { ...node.data, node: preview },
      };
    });
  }, [nodes, preview]);

  useEffect(() => {
    // A preview can finish loading mid-drag. Keep live positions until drop.
    if (!dragStartRef.current) {
      setNodes(baseNodes);
      return;
    }
    setNodes(previous => {
      const live = new Map(previous.map(node => [node.id, node]));
      return baseNodes.map(node => {
        const current = live.get(node.id);
        return current ? { ...node, position: current.position, dragging: current.dragging } : node;
      });
    });
  }, [baseNodes]);

  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const selectedEdgeIdsRef = useRef(selectedEdgeIds);
  selectedEdgeIdsRef.current = selectedEdgeIds;

  // The editor owns selection (document rebuilds drive the `selected` flags), so
  // translate React Flow's select changes back into node / edge id updates.
  const handleNodesChange = useCallback((changes: NodeChange<CanvasFlowNode>[]) => {
    setNodes((prev) => applyNodeChanges(changes, prev));
    const sizes = new Map<string, ElementSize>();
    let next: Set<string> | null = null;
    for (const change of changes) {
      if (change.type === "dimensions" && change.dimensions && change.resizing === undefined) {
        const { width, height } = change.dimensions;
        if (width > 0 && height > 0) sizes.set(change.id, { width, height });
      }
      if (change.type !== "select") continue;
      if (!next) next = new Set(selectedIdsRef.current);
      if (change.selected) next.add(change.id);
      else next.delete(change.id);
    }
    if (sizes.size) onMeasureObjects(sizes);
    if (!next) return;
    selectedIdsRef.current = next;
    handlers.current.onSelectionChange([...next], [...selectedEdgeIdsRef.current]);
  }, [onMeasureObjects]);

  const handleEdgesChange = useCallback((changes: EdgeChange<ArrowFlowEdge>[]) => {
    let next: Set<string> | null = null;
    for (const change of changes) {
      if (change.type !== "select") continue;
      if (!next) next = new Set(selectedEdgeIdsRef.current);
      if (change.selected) next.add(change.id);
      else next.delete(change.id);
    }
    if (!next) return;
    selectedEdgeIdsRef.current = next;
    handlers.current.onSelectionChange([...selectedIdsRef.current], [...next]);
  }, []);

  // Dragging a frame carries the cards fully inside it. React Flow moves only
  // the selected nodes, so followers are translated locally during the drag and
  // committed together with the selection on drop.
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const followRef = useRef<{ id: string; x: number; y: number }[] | null>(null);

  const handleDragStart = useCallback((
    _event: MouseEvent | TouchEvent,
    node: CanvasFlowNode,
    dragged: CanvasFlowNode[],
  ) => {
    dragStartRef.current = { x: node.position.x, y: node.position.y };
    followRef.current = null;
    const current = docRef.current;
    if (!current || current.groups.length === 0) return;
    const draggedIds = new Set(dragged.map((item) => item.id));
    draggedIds.add(node.id);
    const groups = current.groups.filter((group) => draggedIds.has(group.id) && group.moveContents);
    if (groups.length === 0) return;
    const followers: { id: string; x: number; y: number }[] = [];
    for (const card of current.nodes) {
      if (draggedIds.has(card.id)) continue;
      const inside = groups.some(group => containsCard(group, card));
      if (inside) followers.push({ id: card.id, x: card.x, y: card.y });
    }
    followRef.current = followers.length > 0 ? followers : null;
  }, []);

  const handleDrag = useCallback((_event: MouseEvent | TouchEvent, node: CanvasFlowNode) => {
    const start = dragStartRef.current;
    const followers = followRef.current;
    if (!start || !followers) return;
    const dx = node.position.x - start.x;
    const dy = node.position.y - start.y;
    const origins = new Map(followers.map((item) => [item.id, item]));
    setNodes((prev) => prev.map((item) => {
      const origin = origins.get(item.id);
      if (!origin) return item;
      const x = origin.x + dx;
      const y = origin.y + dy;
      if (item.position.x === x && item.position.y === y) return item;
      return { ...item, position: { x, y } };
    }));
  }, []);

  const handleDragStop = useCallback((_event: MouseEvent | TouchEvent, node: CanvasFlowNode) => {
    dragStartRef.current = null;
    const followers = followRef.current;
    followRef.current = null;
    const current = docRef.current;
    if (!current) return;
    const known = new Set(current.nodes.map((item) => item.id));
    for (const group of current.groups) known.add(group.id);
    const followIds = new Set(followers?.map((item) => item.id) ?? []);
    const moves = getNodes()
      .filter((item) => (item.selected || item.id === node.id || followIds.has(item.id)) && known.has(item.id))
      .map((item) => ({ id: item.id, x: item.position.x, y: item.position.y }));
    if (moves.length === 0) return;
    handlers.current.onMoveMany(moves);
  }, [getNodes]);

  const isValidConnection = useCallback((connection: Connection | Edge) => {
    const { source, target, sourceHandle, targetHandle } = connection;
    if (!sourceHandle || !targetHandle) return false;
    if (source === target) return false;
    return !docRef.current.edges.some((edge) =>
      edge.source === source
      && edge.target === target
      && edge.sourceHandle === (sourceHandle ?? null)
      && edge.targetHandle === (targetHandle ?? null));
  }, []);

  const handleConnect = useCallback((connection: Connection) => {
    handlers.current.onConnect(connection);
  }, []);

  const lastFocus = useRef<number | null>(null);
  useEffect(() => {
    if (!focusRequest || lastFocus.current === focusRequest.nonce) return;
    lastFocus.current = focusRequest.nonce;
    setCenter(
      focusRequest.x + focusRequest.width / 2,
      focusRequest.y + focusRequest.height / 2,
      { zoom: 1, duration: motionDurationMs("base") },
    );
  }, [focusRequest, setCenter]);

  const lastFit = useRef(0);
  useEffect(() => {
    if (fitSignal <= lastFit.current) return;
    lastFit.current = fitSignal;
    const raf = requestAnimationFrame(() => {
      if (docRef.current.nodes.length === 0 && docRef.current.groups.length === 0) {
        void setViewport({ x: 0, y: 0, zoom: 1 });
      } else {
        void fitView({ padding: 0.2, duration: motionDurationMs("base") });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [fitSignal, fitView, setViewport]);

  const lastInsert = useRef(0);
  useEffect(() => {
    if (insertSignal <= lastInsert.current) return;
    lastInsert.current = insertSignal;
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const position = screenToFlowPosition({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
    handlers.current.onInsertAt(position);
  }, [insertSignal, screenToFlowPosition]);

  const toast = useToast();
  const { t } = useT();
  const actions = useObjectActions();
  const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    const target = draggedObject(event.dataTransfer);
    if (!event.dataTransfer.types.includes("Files") && !event.dataTransfer.types.includes(PRESET_MIME) && !target) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  }, []);

  const handleDrop = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    const target = draggedObject(event.dataTransfer);
    if (target) {
      event.preventDefault();
      event.stopPropagation();
      const source = draggedObject(event.dataTransfer, true);
      if (!source) return;
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const path = handlers.current.canvasPath;
      void actions.lookup(source).then(async entry => {
        if (!entry || !wrapperRef.current || path !== handlers.current.canvasPath) return;
        if (entry.hint && normalizePath(entry.hint.path) === normalizePath(path)) return toast(t["global.missing"], "error");
        const uri = await actions.link(entry);
        if (uri && wrapperRef.current && path === handlers.current.canvasPath)
          handlers.current.onDropTarget({ kind: "object", uri, title: entry.title }, position);
      });
      return;
    }
    if (event.dataTransfer.files.length) {
      event.preventDefault();
      event.stopPropagation();
      handlers.current.onImages(screenToFlowPosition({ x: event.clientX, y: event.clientY }), Array.from(event.dataTransfer.files));
      return;
    }
    const raw = event.dataTransfer.getData(PRESET_MIME);
    if (!raw) return;
    event.preventDefault();
    let preset: CanvasPreset;
    try {
      preset = JSON.parse(raw) as CanvasPreset;
    } catch {
      return;
    }
    if (!preset || typeof preset.width !== "number" || typeof preset.height !== "number") return;
    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    handlers.current.onDropPreset(preset, position);
  }, [screenToFlowPosition, toast, t, actions]);

  const handleDoubleClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (tool !== "select") return;
    const target = event.target as HTMLElement;
    if (target.closest(".react-flow__node") || target.closest(".react-flow__edge")) return;
    if (target.closest(".react-flow__edgelabel-renderer")) return;
    if (!target.closest(".react-flow__pane")) return;
    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    handlers.current.onInsertAt(position);
  }, [tool, screenToFlowPosition]);

  // Frame drawing is a modal gesture: swallow the pane pointer-down and track
  // the pointer on the window so the rectangle survives leaving the wrapper.
  const [drawRect, setDrawRect] = useState<NodeBounds | null>(null);

  const handleDrawPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (!drawGroupMode || event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest(".react-flow__panel")) return;
    event.preventDefault();
    event.stopPropagation();
    const start = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    setDrawRect({ x: start.x, y: start.y, width: 0, height: 0 });

    const handleMove = (moveEvent: PointerEvent) => {
      const point = screenToFlowPosition({ x: moveEvent.clientX, y: moveEvent.clientY });
      setDrawRect({
        x: Math.min(start.x, point.x),
        y: Math.min(start.y, point.y),
        width: Math.abs(point.x - start.x),
        height: Math.abs(point.y - start.y),
      });
    };
    const finish = (upEvent: PointerEvent | null) => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      setDrawRect(null);
      if (!upEvent) return;
      const point = screenToFlowPosition({ x: upEvent.clientX, y: upEvent.clientY });
      const width = Math.round(Math.abs(point.x - start.x));
      const height = Math.round(Math.abs(point.y - start.y));
      const bounds: NodeBounds = width < 60 || height < 60
        ? {
          x: Math.round(start.x),
          y: Math.round(start.y),
          width: DEFAULT_GROUP_WIDTH,
          height: DEFAULT_GROUP_HEIGHT,
        }
        : {
          x: Math.round(Math.min(start.x, point.x)),
          y: Math.round(Math.min(start.y, point.y)),
          width,
          height,
        };
      onCreateGroup(bounds);
    };
    const handleUp = (upEvent: PointerEvent) => finish(upEvent);
    const handleCancel = () => finish(null);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
  }, [drawGroupMode, onCreateGroup, screenToFlowPosition]);

  const handleMoveEnd = useCallback((_: MouseEvent | TouchEvent | null, viewport: Viewport) => {
    handlers.current.onViewportChange({ x: viewport.x, y: viewport.y, zoom: viewport.zoom });
  }, []);

  return (
    <div
      ref={wrapperRef}
      data-tool={tool}
      className={`canvas-flow w-full h-full${drawGroupMode ? " cursor-crosshair" : ""}`}
      onPointerMoveCapture={event => { pointer.current = { x: event.clientX, y: event.clientY }; }}
      onPointerLeave={() => { pointer.current = null; }}
      onPointerDownCapture={handleDrawPointerDown}
      onDoubleClick={handleDoubleClick}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <ReactFlow
        nodes={visibleNodes}
        edges={baseEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultViewport={doc.viewport}
        minZoom={0.2}
        maxZoom={2.5}
        snapToGrid={values.canvas_snap_to_grid}
        snapGrid={[values.canvas_grid_size, values.canvas_grid_size]}
        zIndexMode="manual"
        elevateNodesOnSelect={false}
        nodesConnectable={!pan}
        nodesDraggable={!pan}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={18}
        connectionLineComponent={ConnectionPreview}
        isValidConnection={isValidConnection}
        onConnect={handleConnect}
        elementsSelectable={!pan}
        nodesFocusable={false}
        edgesFocusable={false}
        deleteKeyCode={null}
        selectionOnDrag={tool === "select"}
        selectionMode={SelectionMode.Partial}
        panOnDrag={pan ? [0, 1, 2] : [1, 2]}
        selectionKeyCode={null}
        multiSelectionKeyCode={["Shift", "Meta", "Control"]}
        zoomOnDoubleClick={false}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onNodeDragStart={handleDragStart}
        onNodeDrag={handleDrag}
        onNodeDragStop={handleDragStop}
        onNodeClick={() => handlers.current.onFocusItem()}
        onEdgeClick={() => handlers.current.onFocusItem()}
        onMoveEnd={handleMoveEnd}
        onSelectionContextMenu={(event, nodes) => {
          if (nodes.length) handlers.current.onNodeContextMenu(nodes[0].id, event);
        }}
        onNodeContextMenu={(event, node) => {
          if (node.id === editingId) return;
          handlers.current.onNodeContextMenu(node.id, event);
        }}
        onEdgeContextMenu={(event, edge) => handlers.current.onEdgeContextMenu(edge.id, event)}
        onPaneClick={event => {
          if (tool === "text") {
            handlers.current.onInsertAt(screenToFlowPosition({ x: event.clientX, y: event.clientY }));
          } else if (!pan) handlers.current.onSelectionChange([], []);
        }}
        onPaneContextMenu={(event) => {
          const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
          handlers.current.onPaneContextMenu(event as React.MouseEvent, position);
        }}
        proOptions={{ hideAttribution: true }}
      >
        <BoardBackdrop grid={gridPreview ?? values.canvas_grid_size} />
        {drawRect && (
          <ViewportPortal>
            <div
              className="pointer-events-none absolute rounded-card border-2 border-dashed"
              style={{
                transform: `translate(${drawRect.x}px, ${drawRect.y}px)`,
                width: drawRect.width,
                height: drawRect.height,
                borderColor: "var(--accent)",
                backgroundColor: "var(--accent-muted)",
              }}
            />
          </ViewportPortal>
        )}
        {showMiniMap && values.canvas_show_minimap && (
          <MiniMap
            position="bottom-right"
            style={wide ? undefined : { bottom: 50, width: 128, height: 90 }}
            pannable
            zoomable
            nodeColor={(node) => {
              if (node.type === "frame") {
                const frame = node.data as GroupFlowNode["data"];
                const base = node.selected ? "var(--accent)" : frame.group.color || "rgb(var(--c-strong))";
                return `color-mix(in srgb, ${base} ${node.selected ? 45 : 20}%, transparent)`;
              }
              if (node.selected) return "var(--accent)";
              const data = node.data as BoardFlowNode["data"];
              return (data.node.kind !== "image" && data.node.color) || "rgb(var(--c-strong))";
            }}
          />
        )}
      </ReactFlow>
    </div>
  );
}

export default function BoardFlow(props: Props) {
  return (
    <ReactFlowProvider>
      <FlowInner {...props} />
      <CanvasGridControls onPreview={props.onGridPreview} onFit={props.onFit} />
    </ReactFlowProvider>
  );
}
