import type { CSSProperties, ReactNode } from "react";

interface Props {
  /** Domain palette `name` colour; omit for the neutral fallback. */
  color?: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  title?: string;
  /** Radar inactive axes use a dashed border. */
  inactive?: boolean;
  /** Radar hover raises the chip to the elevated surface. */
  elevated?: boolean;
  /** Mix the domain colour into the background at this percentage. */
  tintPercent?: number;
}

/** Rounded domain chip shared by the radar and the capability summary. */
export default function GrowthDomainBadge({
  color,
  children,
  className = "",
  style,
  title,
  inactive = false,
  elevated = false,
  tintPercent,
}: Props) {
  const tint =
    tintPercent !== undefined && color
      ? `color-mix(in srgb, ${color} ${tintPercent}%, transparent)`
      : undefined;
  return (
    <span
      title={title}
      className={`whitespace-nowrap rounded-chip border px-2 py-1 leading-none transition-colors ${
        elevated ? "bg-elevated" : "bg-surface"
      } ${inactive ? "border-dashed" : ""} ${
        color ? "" : "border-strong/40 text-secondary"
      } ${className}`}
      style={{
        lineHeight: 1,
        ...(color ? { borderColor: color, color } : {}),
        ...(tint ? { backgroundColor: tint } : {}),
        ...style,
      }}
    >
      {children}
    </span>
  );
}
