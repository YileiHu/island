import { useEffect, useRef, useState } from "react";
import { FileWarning, Frame } from "lucide-react";
import { bounds } from "../../lib/canvas/geometry";
import type { CanvasParser } from "../../lib/canvas/parseCache";
import type { CanvasFile } from "../../shared/models";
import { Skeleton } from "../Skeleton";

// Retain only the miniature geometry, never card text, notes or links.
function miniature({ corrupt, doc }: ReturnType<CanvasParser>) {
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
  const unit = Math.max(width / 260, height / 150, 1.8);
  const w = unit * 272;
  const h = unit * 162;
  return (
    <svg viewBox={`${(minX + maxX - w) / 2} ${(minY + maxY - h) / 2} ${w} ${h}`} className="h-full w-full">
      {groups.map((g) => (
        <rect key={g.id} x={g.x} y={g.y} width={g.width} height={g.height} rx={unit * 5} stroke={g.color || "currentColor"} strokeOpacity={0.4} strokeWidth={unit}
          fill={g.color || "currentColor"} fillOpacity={0.09} />
      ))}
      {doc.edges.slice(0, 160).map((edge) => {
        const a = byId.get(edge.source);
        const b = byId.get(edge.target);
        return a && b && (
          <line key={edge.id} x1={a.x + a.width / 2} y1={a.y + a.height / 2}
            x2={b.x + b.width / 2} y2={b.y + b.height / 2} stroke={edge.color || "currentColor"} strokeWidth={unit * 1.5} strokeOpacity={0.75} />
        );
      })}
      {nodes.map(n => {
        const color = n.color || "var(--accent)";
        const radius = Math.min(unit * 4, n.height / 5, n.width / 5);
        return (
          <g key={n.id} transform={`translate(${n.x} ${n.y})`}>
            <rect width={n.width} height={n.height} rx={radius}
              fill={`color-mix(in srgb, ${color} 20%, rgb(var(--c-surface)))`}
              stroke={color} strokeWidth={unit} strokeOpacity={0.8} />
            <rect width={radius} height={n.height} rx={radius / 2} fill={color} />
          </g>
        );
      })}
    </svg>
  );
}

export default function CanvasThumbnail({ file, active, parse }: { parse: CanvasParser; file: CanvasFile; active: boolean }) {
  const host = useRef<HTMLSpanElement>(null);
  const [preview, setPreview] = useState<{ stamp: number; image: ReturnType<typeof miniature> }>();
  useEffect(() => {
    if (!active || !host.current || preview?.stamp === file.modifiedAt) return;
    let cancelled = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || cancelled) return;
      observer.disconnect();
      void window.desktop.readCanvas(file.path)
        .then(content => cancelled ? null : miniature(parse(content)))
        .catch(() => null)
        .then((image) => {
          if (!cancelled) setPreview({ stamp: file.modifiedAt, image });
        });
    });
    observer.observe(host.current);
    return () => { cancelled = true; observer.disconnect(); };
  }, [active, file.path, file.modifiedAt, preview?.stamp, parse]);

  return (
    <span ref={host} aria-hidden className="flex h-full w-full items-center justify-center p-3 text-muted"
      style={{ backgroundImage: "radial-gradient(rgb(var(--c-strong) / 0.4) 0.8px, transparent 1px)", backgroundSize: "14px 14px" }}>
      {preview ? preview.image ?? <FileWarning size={18} className="text-warning" /> : <Skeleton className="h-full w-full" />}
    </span>
  );
}
