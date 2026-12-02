import type { CSSProperties, ReactNode } from "react";

interface Props {
  /** Positioning classes supplied by the caller (absolute / fixed). */
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Read-only floating hint used by growth charts and the diary heatmap. The
 * surface / border / shadow match the popover layer; positioning stays with
 * the owning chart so it can clamp or flip against its own geometry.
 */
export default function GrowthTooltip({ className = "", style, children }: Props) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none z-10 whitespace-nowrap rounded-control border border-strong/60 bg-surface px-3 py-1.5 text-caption shadow-popover ${className}`}
      style={style}
    >
      {children}
    </div>
  );
}
