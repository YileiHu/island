import type { CSSProperties, ReactNode, Ref } from "react";

interface Props {
  ref?: Ref<HTMLDivElement>;
  id?: string;
  /** Positioning classes supplied by the caller (absolute / fixed). */
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Read-only floating hint: the surface / border / shadow of the popover layer,
 * with no positioning of its own. Callers anchor it against their own geometry
 * (charts clamp and flip, grids place it above or below the hovered cell).
 */
export default function FloatingTooltip({ ref, id, className = "", style, children }: Props) {
  return (
    <div
      ref={ref}
      id={id}
      role={id ? "tooltip" : undefined}
      aria-hidden={id ? undefined : true}
      data-glass-surface
      className={`pointer-events-none z-10 whitespace-nowrap rounded-control border border-strong/60 bg-surface px-3 py-1.5 text-caption shadow-popover ${className}`}
      style={style}
    >
      {children}
    </div>
  );
}
