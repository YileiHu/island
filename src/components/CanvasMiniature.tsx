import { Frame } from "lucide-react";
import { bounds } from "../lib/canvas/geometry";
import type { ReactNode } from "react";
import type { CanvasDoc, CanvasEdge, CanvasNode } from "../lib/canvas/model";

// Embedded boards use geometry alone. The library supplies visible content.
interface Details {
  card(node: CanvasNode, unit: number): ReactNode;
  edge(edge: CanvasEdge, a: CanvasNode, b: CanvasNode, unit: number): ReactNode;
}
export function miniature({ corrupt, doc }: { corrupt: boolean; doc: CanvasDoc }, details?: Details) {
  if (corrupt) return null;
  if (!doc.groups.length && !doc.nodes.length) {
    return <Frame size={30} strokeWidth={1.3} className="rounded-control bg-elevated p-1 text-tertiary" />;
  }
  const nodes = doc.nodes.slice(0, 100);
  const groups = doc.groups.slice(0, 24);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const { minX, minY, maxX, maxY } = bounds([...groups, ...nodes]);
  const width = maxX - minX;
  const height = maxY - minY;
  // Keep sparse boards at a natural scale instead of filling the tile with one node.
  const unit = Math.max(width / 260, height / 150, details ? 1.25 : 1.8);
  const w = unit * 272;
  const h = unit * 162;
  const labels = details && groups.some(g => g.name);
  const top = labels ? 12 * unit : 0;
  return (
    <svg viewBox={`${(minX + maxX - w) / 2} ${(minY + maxY - h) / 2 - top} ${w} ${h + top}`} className="h-full w-full">
      {groups.map((g) => (
        <rect key={g.id} x={g.x} y={g.y} width={g.width} height={g.height} rx={unit * 5} stroke={g.color || "currentColor"} strokeOpacity={0.4} strokeWidth={unit}
          fill={g.color || "currentColor"} fillOpacity={0.09} />
      ))}
      {doc.edges.slice(0, 160).map((edge) => {
        const a = byId.get(edge.source);
        const b = byId.get(edge.target);
        if (!a || !b) return null;
        if (details) return details.edge(edge, a, b, unit);
        return (
          <line key={edge.id} x1={a.x + a.width / 2} y1={a.y + a.height / 2}
            x2={b.x + b.width / 2} y2={b.y + b.height / 2} stroke={edge.color || "currentColor"} strokeWidth={unit * 1.5} strokeOpacity={0.75} />
        );
      })}
      {nodes.map(n => {
        const color = n.kind === "image" ? "rgb(var(--c-strong))" : n.color || "var(--accent)";
        const radius = Math.min(unit * 4, n.height / 5, n.width / 5);
        return (
          <g key={n.id} transform={`translate(${n.x} ${n.y})`}>
            <rect width={n.width} height={n.height} rx={radius}
              fill={`color-mix(in srgb, ${color} 20%, rgb(var(--c-surface)))`}
              stroke={n.kind === "image" ? "none" : color} strokeWidth={unit} strokeOpacity={0.8} />
            {n.kind !== "image" && <rect width={radius} height={n.height} rx={radius / 2} fill={color} />}
            {details?.card(n, unit)}
          </g>
        );
      })}
      {labels && groups.map(g => g.name && g.width >= 22 * unit && (
        <foreignObject key={g.id} x={g.x} y={g.y - 13 * unit} width={g.width} height={13 * unit}>
          <div className="truncate font-semibold text-primary" style={{ fontSize: unit * 10, lineHeight: 1.25 }}>
            {g.name.slice(0, 80)}
          </div>
        </foreignObject>
      ))}
    </svg>
  );
}

