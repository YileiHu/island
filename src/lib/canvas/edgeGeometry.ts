import { getBezierPath, getSmoothStepPath, getStraightPath, Position, type XYPosition } from "@xyflow/react";
import { isStep, type Bend, type CanvasEdgeStyle, type CanvasLineStyle, type EdgeEnd } from "./model";
import { avoidCards, manualRoute, quadraticMidpoint, stepPath, type Obstacle } from "./edgeRouting";

const CURVATURE = 0.3;
const OUTWARD = {
  [Position.Left]: [-1, 0],
  [Position.Right]: [1, 0],
  [Position.Top]: [0, -1],
  [Position.Bottom]: [0, 1],
} as const;

export function dashPattern(style: CanvasLineStyle, width: number) {
  const gap = width + 2.5;
  switch (style) {
    case "solid": return undefined;
    case "dashed": return `6 ${gap}`;
    case "dotted": return `0 ${gap}`;
    case "dashDot": return `7 ${gap} 0 ${gap}`;
  }
}

// Local +x points from the handle into the shaft. Reserve the round cap
// outside hollow shapes, keeping their interiors transparent on any backdrop.
export function endShape(kind: EdgeEnd, width: number) {
  const length = 4 + width * 1.25;
  const radius = 3 + width;
  const outline = Math.min(width, 1.5 + width * 0.25);
  const inset = outline / 2;
  const cap = width / 2;
  const open = kind.startsWith("hollow") || kind === "bar" || kind === "arrow";
  let setback = 0;
  let d = "";
  switch (kind) {
    case "none": break;
    case "triangle":
    case "hollowTriangle":
    case "arrow":
      d = `M ${length} ${-radius} L ${open ? inset : 0} 0 L ${length} ${radius}`;
      if (kind !== "arrow") d += " Z";
      setback = kind === "arrow" ? cap + inset : length + (open ? cap : 0);
      break;
    case "circle":
    case "hollowCircle": {
      const r = radius - (open ? inset : 0);
      d = `M ${radius - r} 0 a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
      setback = 2 * radius + cap - (open ? inset : 0.5);
      break;
    }
    case "diamond":
    case "hollowDiamond": {
      const x = open ? inset : 0;
      d = `M ${x} 0 L ${length} ${-radius} L ${2 * length - x} 0 L ${length} ${radius} Z`;
      setback = 2 * length + cap - (open ? inset : 0.5);
      break;
    }
    case "bar":
      d = `M ${inset} ${-radius} V ${radius}`;
      setback = inset + cap;
  }
  return { d, setback, open, outline };
}

export function edgeGeometry(
  source: XYPosition, target: XYPosition, sourcePosition: Position, targetPosition: Position,
  style: CanvasEdgeStyle & { bends?: Bend[] }, width: number,
  obstacles?: { boxes: Obstacle[]; terminals: Obstacle[] },
) {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const distance = Math.hypot(dx, dy);
  const center = { x: (source.x + target.x) / 2, y: (source.y + target.y) / 2 };
  const arc = style.pathType === "arc";
  const cp = { x: center.x - 2 * dy * style.arc, y: center.y + 2 * dx * style.arc };
  const straight = (style.pathType === "straight" || arc) && distance > 0;
  const a = endShape(style.sourceEnd, width);
  const b = endShape(style.targetEnd, width);
  const scale = straight ? Math.min(1, distance / (a.setback + b.setback + width)) : 1;
  function place(point: XYPosition, position: Position, shape: typeof a, sign: number) {
    const vx = arc ? cp.x - point.x : sign * dx;
    const vy = arc ? cp.y - point.y : sign * dy;
    const norm = Math.hypot(vx, vy);
    const [x, y] = straight ? [vx / norm, vy / norm] : OUTWARD[position];
    return {
      ...shape,
      transform: `translate(${point.x} ${point.y}) rotate(${Math.atan2(y, x) * 180 / Math.PI}) scale(${scale})`,
      x: point.x + x * shape.setback * scale,
      y: point.y + y * shape.setback * scale,
    };
  }
  const start = place(source, sourcePosition, a, 1);
  const end = place(target, targetPosition, b, -1);
  const args = { sourceX: start.x, sourceY: start.y, targetX: end.x, targetY: end.y, sourcePosition, targetPosition };
  let path: string;
  let blocked = false;
  let radius = style.pathType === "rounded" ? 10 : 0;
  let points: Bend[] = [];
  let handles: Bend[] = [];
  if (isStep(style.pathType)) {
    const [sx, sy] = OUTWARD[sourcePosition], [tx, ty] = OUTWARD[targetPosition];
    if (style.bends?.length) {
      points = manualRoute(start, end, style.bends, center, OUTWARD[sourcePosition], OUTWARD[targetPosition]);
    } else {
      // React Flow emits one quadratic control point per turn, even at radius 0.
      const [base] = getSmoothStepPath({ ...args, borderRadius: 0 });
      const turns = Array.from(base.matchAll(/Q\s*([^,\s]+)[,\s]+([^,\s]+)/g),
        ([, x, y]) => ({ x: Number(x), y: Number(y) }));
      points = [start, ...turns, end];
      if (style.avoidNodes && obstacles) {
        const route = (offset: number, boxes: Obstacle[]) => avoidCards(points,
          { x: start.x + sx * offset, y: start.y + sy * offset },
          { x: end.x + tx * offset, y: end.y + ty * offset },
          boxes, obstacles.terminals);
        let detour = route(18, obstacles.boxes);
        if (!detour) {
          // Try a tighter channel before giving up on crowded boards.
          const tight = obstacles.boxes.map(({ left, top, right, bottom }) => ({
            left: left + 8, top: top + 8, right: right - 8, bottom: bottom - 8,
          }));
          detour = route(10, tight);
          if (detour) radius = Math.min(radius, 5);
        }
        if (detour) points = detour;
        else blocked = true;
      }
    }
    ({ path, handles } = stepPath(points, radius));
    if (points.length === 2) {
      const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      points.splice(1, 0, middle);
      handles.push(middle);
    }
  } else if (arc) {
    path = `M ${start.x} ${start.y} Q ${cp.x} ${cp.y} ${end.x} ${end.y}`;
    handles.push(quadraticMidpoint(start, cp, end));
  } else {
    [path] = style.pathType === "straight" ? getStraightPath(args) : getBezierPath({ ...args, curvature: CURVATURE });
  }
  return { path, ends: [start, end], scale, sourcePosition, targetPosition, pathType: style.pathType,
    center, points, blocked, handles, arc: style.arc };
}

// Bezier labels store the cubic parameter, not the fraction of arc length.
// Match getBezierPath's handle offsets to preserve off-centre labels.
function control(a: XYPosition, b: XYPosition, side: Position) {
  const [x, y] = OUTWARD[side];
  const distance = (b.x - a.x) * x + (b.y - a.y) * y;
  const offset = distance >= 0 ? distance / 2 : CURVATURE * 25 * Math.sqrt(-distance);
  return { x: a.x + x * offset, y: a.y + y * offset };
}

function pointSampler({ path, ends: [a, b], sourcePosition, targetPosition, pathType }: ReturnType<typeof edgeGeometry>) {
  if (pathType === "bezier") {
    const c = control(a, b, sourcePosition);
    const d = control(b, a, targetPosition);
    return (t: number) => {
      const u = 1 - t;
      const at = (k: "x" | "y") => u ** 3 * a[k] + 3 * u * u * t * c[k] + 3 * u * t * t * d[k] + t ** 3 * b[k];
      return { x: at("x"), y: at("y") };
    };
  }
  const curve = document.createElementNS("http://www.w3.org/2000/svg", "path");
  curve.setAttribute("d", path);
  const length = curve.getTotalLength();
  return (fraction: number) => curve.getPointAtLength(length * fraction);
}

export function measureEdge(geometry: ReturnType<typeof edgeGeometry>) {
  const pointAt = pointSampler(geometry);
  function nearest(pointer: XYPosition) {
    let best = 0.5;
    let min = Infinity;
    let from = 0, to = 1;
    for (const count of [64, 16, 16]) {
      const step = (to - from) / count;
      for (let i = 0; i <= count; i++) {
        const t = from + i * step;
        const p = pointAt(t);
        const dist = (p.x - pointer.x) ** 2 + (p.y - pointer.y) ** 2;
        if (dist < min) {
          min = dist;
          best = t;
        }
      }
      from = Math.max(0, best - step);
      to = Math.min(1, best + step);
    }
    return best;
  }
  return { pointAt, nearest };
}
