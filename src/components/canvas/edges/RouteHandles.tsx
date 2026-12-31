import { useRef } from "react";
import { useReactFlow, type XYPosition } from "@xyflow/react";
import { useT } from "../../../i18n";
import { clamp, type Bend } from "../../../lib/canvas/model";
import type { edgeGeometry } from "../../../lib/canvas/edgeGeometry";
import { moveCorner } from "../../../lib/canvas/edgeRouting";
import Button from "../../Button";
import styles from "../CanvasSurface.module.css";

type Geometry = ReturnType<typeof edgeGeometry>;
export type RouteChange = { arc: number } | { bends: Bend[] | undefined };

interface RouteDrag {
  base: Geometry;
  index: number;
  origin: Bend;
  pointerId: number;
  patch: RouteChange | null;
  axis?: keyof Bend;
}

function dragDelta(state: RouteDrag, point: Bend, zoom: number): Bend {
  const delta = { x: point.x - state.origin.x, y: point.y - state.origin.y };
  if (state.base.pathType === "arc") return delta;

  const major = Math.abs(delta.x) >= Math.abs(delta.y) ? "x" : "y";
  const minor = major === "x" ? "y" : "x";
  const points = state.base.points;
  if (points.length === 3) {
    // A single elbow can unfold in two directions. Decide once per gesture.
    if (points[0].x !== points[2].x && points[0].y !== points[2].y) {
      if (!state.axis && Math.abs(delta[major]) * zoom >= 6) state.axis = major;
      if (state.axis) delta[state.axis === "x" ? "y" : "x"] = 0;
    }
    if (Math.abs(delta.x) * zoom < 6) delta.x = 0;
    if (Math.abs(delta.y) * zoom < 6) delta.y = 0;
  } else {
    // Suppress small transverse motion without locking out deliberate diagonals.
    const tolerance = Math.min(8, Math.max(3, Math.abs(delta[major]) * zoom * 0.15));
    if (Math.abs(delta[minor]) * zoom < tolerance) delta[minor] = 0;
    if (Math.abs(delta[major]) * zoom < 3) delta[major] = 0;
  }
  return delta;
}

// Apply movement to the original geometry, not the visible point on the curve.
function adjust(g: Geometry, index: number, delta: Bend, source: Bend): RouteChange | null {
  if (g.pathType === "arc") {
    const dx = 2 * (g.center.x - source.x), dy = 2 * (g.center.y - source.y);
    const value = g.arc + (delta.y * dx - delta.x * dy) / (dx * dx + dy * dy || 1);
    return { arc: clamp(Math.round(value * 100) / 100, -1, 1) };
  }
  const bends = moveCorner(g.points, index + 1, delta, g.center);
  return bends ? { bends: bends.length ? bends : undefined } : null;
}

export default function RouteHandles({ geometry, source, preview, commit }: {
  geometry: Geometry;
  source: XYPosition;
  preview: (patch: RouteChange | null) => void;
  commit: (patch: RouteChange) => void;
}) {
  const { t } = useT();
  const { screenToFlowPosition, getZoom } = useReactFlow();
  const pointerPosition = (event: React.PointerEvent) =>
    screenToFlowPosition({ x: event.clientX, y: event.clientY }, { snapToGrid: false });
  const drag = useRef<RouteDrag | null>(null);
  const cancel = () => {
    drag.current = null;
    preview(null);
  };
  // Capture on the stable wrapper: dragging a turn can add or merge adjacent turns.
  return (
    <div
      className="nodrag nopan absolute left-0 top-0 z-10"
      onPointerMove={(event) => {
        const state = drag.current;
        if (!state || state.pointerId !== event.pointerId) return;
        const point = pointerPosition(event);
        const delta = dragDelta(state, point, getZoom());
        state.patch = adjust(state.base, state.index, delta, source);
        preview(state.patch);
      }}
      onPointerUp={(event) => {
        if (event.pointerId !== drag.current?.pointerId) return;
        const patch = drag.current?.patch;
        cancel();
        if (patch) commit(patch);
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
    >
      {geometry.blocked && (
        <span className="absolute whitespace-nowrap rounded-chip bg-surface px-2 py-1 text-caption text-secondary shadow-popover"
          style={{ left: source.x, top: source.y, transform: "translate(-50%, -150%)" }}>
          {t["canvas.routeBlocked"]}
        </span>
      )}
      {geometry.handles.map((p, index) => (
        <Button
          key={index}
          size="icon-xs"
          variant="ghost"
          title={t[geometry.pathType === "arc" ? "canvas.dragArc" : "canvas.dragBend"]}
          className="nodrag nopan cursor-move touch-none pointer-events-auto"
          style={{ position: "absolute", left: p.x, top: p.y, translate: "-50% -50%" }}
          onPointerDown={(event) => {
            if (event.button !== 0 || drag.current) return;
            event.stopPropagation();
            event.currentTarget.parentElement?.setPointerCapture(event.pointerId);
            drag.current = { base: geometry, index, pointerId: event.pointerId, patch: null,
              origin: pointerPosition(event) };
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && drag.current) {
              event.stopPropagation();
              cancel();
              return;
            }
            const dx = Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
            const dy = Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
            if (!dx && !dy) return;
            event.preventDefault();
            event.stopPropagation();
            const step = event.shiftKey ? 16 : 4;
            const patch = adjust(geometry, index, { x: dx * step, y: dy * step }, source);
            if (patch) commit(patch);
          }}
        >
          <span className={`${styles.bend} size-3 rounded-full border-2 border-accent bg-surface`} />
        </Button>
      ))}
    </div>
  );
}
