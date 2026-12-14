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
    return (
      <span className="flex h-full w-full items-center justify-center rounded-chip text-tertiary"
        style={{ backgroundImage: "radial-gradient(rgb(var(--c-strong) / 0.6) 1px, transparent 1px)", backgroundSize: "8px 8px" }}>
        <Frame size={20} strokeWidth={1.5} className="rounded-chip bg-surface p-0.5" />
      </span>
    );
  }
  const nodes = doc.nodes.slice(0, 100);
  const groups = doc.groups.slice(0, 24);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const { minX, minY, maxX, maxY } = bounds([...groups, ...nodes]);
  const width = maxX - minX;
  const height = maxY - minY;
  const unit = Math.max(width / 64, height / 36);
  return (
    <svg viewBox={`${minX} ${minY} ${width} ${height}`} className="h-full w-full">
      {groups.map((g) => (
        <rect key={g.id} x={g.x} y={g.y} width={g.width} height={g.height} rx={unit * 3}
          fill={g.color || "currentColor"} fillOpacity={0.18} />
      ))}
      {doc.edges.slice(0, 160).map((edge) => {
        const a = byId.get(edge.source);
        const b = byId.get(edge.target);
        return a && b && (
          <line key={edge.id} x1={a.x + a.width / 2} y1={a.y + a.height / 2}
            x2={b.x + b.width / 2} y2={b.y + b.height / 2} stroke={edge.color || "currentColor"} strokeWidth={unit} />
        );
      })}
      {nodes.map((n) => (
        <rect key={n.id} x={n.x} y={n.y} width={n.width} height={n.height} rx={unit * 1.5}
          fill={n.color || "var(--accent)"} fillOpacity={0.75} />
      ))}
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
    <span ref={host} aria-hidden className="flex h-12 w-[76px] shrink-0 items-center justify-center rounded-control bg-tint/[0.05] p-1.5 text-muted">
      {preview ? preview.image ?? <FileWarning size={18} className="text-warning" /> : <Skeleton className="h-full w-full" />}
    </span>
  );
}
