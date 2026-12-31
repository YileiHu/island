import EdgeEnds from "../../EdgeEnds";
import { canvasLabelClass, canvasTintBackground } from "../canvasLabel";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  useReactFlow,
  useStore,
  type ConnectionLineComponentProps,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import { useSettings } from "../../../lib/settings";
import { isStep, normalizeEdgeStyle, type CanvasEdge, type CanvasEdgeStyle } from "../../../lib/canvas/model";
import type { Obstacle } from "../../../lib/canvas/edgeRouting";
import RouteHandles, { type RouteChange } from "./RouteHandles";
import { dashPattern, edgeGeometry, measureEdge } from "../../../lib/canvas/edgeGeometry";

export interface ArrowEdgeData extends Record<string, unknown> {
  edge: CanvasEdge;
  onRoute?: (patch: RouteChange) => void;
  onMove: (position: number) => void;
  onSelect: () => void;
  onContextMenu: (event: React.MouseEvent) => void;
}

export type ArrowFlowEdge = Edge<ArrowEdgeData, "arrow">;

const DRAG_THRESHOLD = 3;

function useObstacles(style: CanvasEdgeStyle, source?: string, target?: string) {
  const enabled = isStep(style.pathType) && style.avoidNodes;
  const nodes = useStore((state) => enabled ? state.nodes : null);
  return useMemo(() => {
    if (!nodes) return;
    const boxes: Obstacle[] = [], terminals: Obstacle[] = [];
    for (const node of nodes) {
      if (node.type !== "board" || node.hidden) continue;
      const { x, y } = node.position;
      const terminal = node.id === source || node.id === target;
      const pad = terminal ? 8 : 16;
      (terminal ? terminals : boxes).push({
        left: x - pad, top: y - pad,
        right: x + (node.measured?.width ?? node.width ?? 0) + pad,
        bottom: y + (node.measured?.height ?? node.height ?? 0) + pad,
      });
    }
    return { boxes, terminals };
  }, [nodes, source, target]);
}

export function ConnectionPreview({ fromX, fromY, toX, toY, fromPosition, toPosition, fromNode, toNode }: ConnectionLineComponentProps) {
  const { values: { canvas_edge_style: style } } = useSettings();
  const obstacles = useObstacles(style, fromNode.id, toNode?.id);
  const { path, ends, scale } = edgeGeometry(
    { x: fromX, y: fromY }, { x: toX, y: toY }, fromPosition, toPosition, style, style.strokeWidth, obstacles,
  );
  const width = style.strokeWidth * scale;
  return (
    <>
      <path d={path} fill="none" stroke="var(--accent)" strokeWidth={width}
        strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashPattern("dashed", width)} />
      <EdgeEnds ends={ends} stroke="var(--accent)" preview />
    </>
  );
}

function ArrowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<ArrowFlowEdge>) {
  const { screenToFlowPosition } = useReactFlow();
  const edge = data?.edge;
  const [draft, setDraft] = useState<RouteChange | null>(null);
  useEffect(() => {
    if (!selected) setDraft(null);
  }, [selected]);
  const style = edge ? (draft && selected ? { ...edge, ...draft } : edge) : normalizeEdgeStyle({});
  const obstacles = useObstacles(style, edge?.source, edge?.target);
  const width = style.strokeWidth + (selected ? 1.25 : 0);
  const stroke = selected ? "var(--accent)" : style.color || "rgb(var(--c-muted))";
  const geometry = useMemo(() => edgeGeometry(
    { x: sourceX, y: sourceY }, { x: targetX, y: targetY },
    sourcePosition, targetPosition, style, width, obstacles,
  ), [sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, width, obstacles]);
  const { path, ends, scale } = geometry;
  const label = edge?.label ?? "";
  const hasLabel = label.trim() !== "";
  const metric = useMemo(() => hasLabel ? measureEdge(geometry) : null, [hasLabel, geometry]);
  const [dragT, setDragT] = useState<number | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; moved: boolean } | null>(null);
  const dragTRef = useRef(0.5);

  const labelPoint = metric?.pointAt(dragT ?? edge?.labelPosition ?? 0.5);
  const editing = selected && data?.onRoute && (isStep(style.pathType) || style.pathType === "arc");
  const liftLabel = editing && labelPoint && geometry.handles.some((p) =>
    Math.abs(p.x - labelPoint.x) < 92 && Math.abs(p.y - labelPoint.y) < 24);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startX: event.clientX, startY: event.clientY, moved: false };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) return;
      drag.moved = true;
    }
    const pointer = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    if (!metric) return;
    const next = metric.nearest(pointer);
    dragTRef.current = next;
    setDragT(next);
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    if (drag.moved) {
      data?.onMove(dragTRef.current);
      setDragT(null);
    } else {
      data?.onSelect();
    }
  };

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={20}
        style={{
          stroke,
          strokeWidth: width * scale,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          strokeDasharray: dashPattern(style.lineStyle, width * scale),
        }}
      />
      <EdgeEnds ends={ends} stroke={stroke} />
      <EdgeLabelRenderer>
        {editing && data?.onRoute && (
          <RouteHandles geometry={geometry} source={{ x: sourceX, y: sourceY }} preview={setDraft} commit={data.onRoute} />
        )}
        {labelPoint && (
          <div
            className={`nodrag nopan absolute touch-none cursor-grab active:cursor-grabbing ${canvasLabelClass(selected)}`}
            data-tooltip={label}
            data-tooltip-plain=""
            style={{
              transform: `translate(-50%, -50%) translate(${labelPoint.x}px, ${labelPoint.y - (liftLabel ? 26 : 0)}px)`,
              pointerEvents: "all",
              backgroundColor: canvasTintBackground(style.color),
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => {
              dragRef.current = null;
              setDragT(null);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              data?.onContextMenu(event);
            }}
            onDragStart={(event) => event.preventDefault()}
          >
            <span className="block max-w-40 truncate">{label}</span>
          </div>
        )}
      </EdgeLabelRenderer>
    </>
  );
}

export default memo(ArrowEdge);
