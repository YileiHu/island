import { parseObjectUri } from "../../shared/objectUri";
import { BookOpen, FileText, Frame, Link2 } from "lucide-react";
import type { CanvasNode } from "../../lib/canvas/model";

export default function TargetIcon({
  node,
  size = 13,
  className = "text-muted",
}: {
  node: CanvasNode;
  size?: number;
  className?: string;
}) {
  const kind = node.target?.kind === "object" ? parseObjectUri(node.target.uri)?.kind : node.target?.kind;
  if (kind === "note") return <FileText size={size} className={`flex-shrink-0 ${className}`} />;
  if (kind === "pdf") return <BookOpen size={size} className={`flex-shrink-0 ${className}`} />;
  if (kind === "canvas") return <Frame size={size} className={`flex-shrink-0 ${className}`} />;
  if (kind) return <Link2 size={size} className={`flex-shrink-0 ${className}`} />;
  return null;
}
