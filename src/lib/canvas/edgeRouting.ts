import type { Bend } from "./model";

export type Obstacle = { left: number; top: number; right: number; bottom: number };

function crosses(a: Bend, b: Bend, box: Obstacle) {
  return Math.min(a.x, b.x) < box.right && Math.max(a.x, b.x) > box.left
    && Math.min(a.y, b.y) < box.bottom && Math.max(a.y, b.y) > box.top;
}

function simplify(points: Bend[]) {
  const result: Bend[] = [];
  for (const p of points) {
    while (result.length >= 2) {
      const a = result[result.length - 2], b = result[result.length - 1];
      if (!(a.x === b.x && b.x === p.x) && !(a.y === b.y && b.y === p.y)) break;
      result.pop();
    }
    const last = result[result.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    result.push(p);
  }
  return result;
}

// Search only the coordinate lines along obstacle boundaries. Incoming direction
// is part of the state so the turn penalty favours fewer bends on similar routes.
function search(a: Bend, b: Bend, boxes: Obstacle[]) {
  const sorted = (values: number[]) => [...new Set(values)].sort((x, y) => x - y);
  const xs = sorted([a.x, b.x, ...boxes.flatMap((r) => [r.left, r.right])]);
  const ys = sorted([a.y, b.y, ...boxes.flatMap((r) => [r.top, r.bottom])]);
  type Visit = { x: number; y: number; p: Bend; vertical?: boolean; cost: number; score: number; prev?: Visit };
  const queue: Visit[] = [{ x: xs.indexOf(a.x), y: ys.indexOf(a.y), p: a, cost: 0, score: 0 }];
  const best = new Map<number, number>();
  while (queue.length) {
    const v = queue.pop()!;
    const visitKey = 2 * (v.y * xs.length + v.x) + Number(v.vertical);
    if (v.cost > (best.get(visitKey) ?? Infinity)) continue;
    if (v.p.x === b.x && v.p.y === b.y) {
      const path: Bend[] = [];
      for (let n: Visit | undefined = v; n; n = n.prev) path.push(n.p);
      return simplify(path.reverse());
    }
    for (const [x, y] of [[v.x - 1, v.y], [v.x + 1, v.y], [v.x, v.y - 1], [v.x, v.y + 1]]) {
      if (xs[x] === undefined || ys[y] === undefined) continue;
      const p = { x: xs[x], y: ys[y] };
      const vertical = v.x === x;
      const key = 2 * (y * xs.length + x) + Number(vertical);
      const cost = v.cost + Math.abs(p.x - v.p.x) + Math.abs(p.y - v.p.y)
        + (v.vertical !== undefined && v.vertical !== vertical ? 24 : 0);
      if (cost >= (best.get(key) ?? Infinity) || boxes.some((r) => crosses(v.p, p, r))) continue;
      best.set(key, cost);
      const score = cost + Math.abs(p.x - b.x) + Math.abs(p.y - b.y);
      let i = queue.length;
      while (i && queue[i - 1].score < score) i--;
      queue.splice(i, 0, { x, y, p, vertical, cost, score, prev: v });
    }
  }
}

export function avoidCards(base: Bend[], first: Bend, last: Bend, boxes: Obstacle[], terminals: Obstacle[]) {
  const active = new Set<Obstacle>();
  let path = base;
  // Expand the grid only when a detour hits another card. Bound work per drag frame.
  for (;;) {
    const hits = boxes.filter((box) => path.some((p, i) => i && crosses(path[i - 1], p, box)));
    if (!hits.length) return simplify(path);
    const size = active.size;
    for (const box of hits) active.add(box);
    if (active.size === size || active.size > 32) return null;
    const middle = search(first, last, [...active, ...terminals]);
    if (!middle) return null;
    path = [base[0], ...middle, base[base.length - 1]];
  }
}

// Bends are stored relative to the handle midpoint, so moving or copying both
// cards preserves the drawing. Reconnect changed endpoints orthogonally.
export function manualRoute(start: Bend, end: Bend, bends: Bend[], center: Bend,
  sourceDir: readonly number[], targetDir: readonly number[]) {
  const inner = bends.map((p) => ({ x: center.x + p.x, y: center.y + p.y }));
  const first = inner[0], last = inner[inner.length - 1];
  // Relative coordinates can round-trip a fraction off the endpoint axis.
  const align = (p: Bend, anchor: Bend, axis: keyof Bend) => {
    if (Math.abs(p[axis] - anchor[axis]) < 1e-6) p[axis] = anchor[axis];
  };
  align(first, start, sourceDir[0] ? "y" : "x");
  align(last, end, targetDir[0] ? "y" : "x");
  // Leave the card along its handle normal before approaching the pinned turn.
  function lead(a: Bend, b: Bend, [dx, dy]: readonly number[]) {
    const along = (b.x - a.x) * dx + (b.y - a.y) * dy;
    if (along > 0 && (dx ? a.y === b.y : a.x === b.x)) return [a];
    const offset = along > 0 ? Math.min(18, along / 2) : 18;
    const stub = { x: a.x + dx * offset, y: a.y + dy * offset };
    return [a, stub, dx ? { x: stub.x, y: b.y } : { x: b.x, y: stub.y }];
  }
  const points = lead(start, first, sourceDir);
  for (const p of inner) {
    const prev = points[points.length - 1];
    if (prev.x !== p.x && prev.y !== p.y) points.push({ x: p.x, y: prev.y });
    points.push(p);
  }
  return simplify([...points, ...lead(end, last, targetDir).reverse()]);
}

export function moveCorner(points: Bend[], index: number, delta: Bend, center: Bend): Bend[] | null {
  const next = points.map(({ x, y }) => ({ x, y }));
  const p = next[index];
  const last = points.length - 1;
  if (last === 2) {
    // A straight span or a single elbow has no free segment. Introduce one
    // offset only on the perpendicular / dominant axis of an intentional drag.
    const a = points[0], b = points[last];
    const axis = a.y === b.y ? "y" : a.x === b.x ? "x"
      : Math.abs(delta.x) >= Math.abs(delta.y) ? "x" : "y";
    if (!delta[axis]) return null;
    p[axis] += delta[axis];
    return [{ x: p.x - center.x, y: p.y - center.y }];
  }

  // Slide whole segments perpendicular to themselves. The segments attached
  // to cards stay on their original axes, even when the pointer moves diagonally.
  for (const i of [index - 1, index]) {
    if (i === 0 || i + 1 === last) continue;
    const axis = points[i].x === points[i + 1].x ? "x" : "y";
    if (!delta[axis]) continue;
    const original = points[i][axis];
    let value = original + delta[axis];
    for (const j of [i - 1, i + 2]) {
      const adjacent = points[j][axis];
      const gap = original - adjacent;
      if (j === 0 || j === last) {
        // Don't let a turn cross its card attachment and trigger a return stub.
        const clearance = Math.min(8, Math.abs(gap));
        value = gap > 0 ? Math.max(value, adjacent + clearance) : Math.min(value, adjacent - clearance);
      } else if (Math.abs(value - adjacent) <= 4 && Math.abs(value - adjacent) < Math.abs(gap)) {
        value = adjacent;
      }
    }
    next[i][axis] = next[i + 1][axis] = value;
  }
  if (p.x === points[index].x && p.y === points[index].y) return null;
  const clean = simplify(next);
  return clean.slice(1, -1).map((v) => ({ x: v.x - center.x, y: v.y - center.y }));
}

// A quadratic passes through this point at t = 1/2, not its control point.
export function quadraticMidpoint(a: Bend, control: Bend, b: Bend): Bend {
  return {
    x: (a.x + 2 * control.x + b.x) / 4,
    y: (a.y + 2 * control.y + b.y) / 4,
  };
}

export function stepPath(points: Bend[], radius: number) {
  let path = `M ${points[0].x} ${points[0].y}`;
  const handles: Bend[] = [];
  for (let i = 1; i < points.length; i++) {
    const p = points[i], a = points[i - 1], b = points[i + 1];
    const distance = (q: Bend) => Math.hypot(q.x - p.x, q.y - p.y);
    const r = b ? Math.min(radius, distance(a) / 2, distance(b) / 2) : 0;
    if (!r) {
      path += ` L ${p.x} ${p.y}`;
      if (b) handles.push(p);
      continue;
    }
    const toward = (q: Bend) => ({
      x: p.x + Math.sign(q.x - p.x) * r,
      y: p.y + Math.sign(q.y - p.y) * r,
    });
    const entry = toward(a), exit = toward(b);
    path += ` L ${entry.x} ${entry.y} Q ${p.x} ${p.y} ${exit.x} ${exit.y}`;
    handles.push(quadraticMidpoint(entry, p, exit));
  }
  return { path, handles };
}
