import type { CSSProperties, ReactNode } from "react";
import Badge from "../Badge";
import { DISPLAY_TITLE_FONT_FAMILY } from "../../lib/displayTitle";

interface Props {
  /** Domain palette `name` colour; omit for the neutral fallback. */
  color?: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  title?: string;
  /** Radar hover raises the chip to the elevated surface. */
  elevated?: boolean;
}

/** Brush-stroke domain label shared by the radar and the capability summary. */
export default function GrowthDomainBadge({
  color,
  children,
  className = "",
  style,
  title,
  elevated = false,
}: Props) {
  // An opaque surface keeps the radar's leader lines behind the lettering.
  const surface = elevated ? "rgb(var(--c-elevated))" : "rgb(var(--c-surface))";
  return (
    <Badge
      variant="outline"
      title={title}
      className={`transition-colors ${className}`}
      style={{
        fontFamily: DISPLAY_TITLE_FONT_FAMILY,
        fontWeight: 600,
        color,
        backgroundColor: color
          ? `color-mix(in srgb, ${color} ${elevated ? 22 : 12}%, ${surface})`
          : surface,
        ...style,
      }}
    >
      <span className="truncate">{children}</span>
    </Badge>
  );
}
