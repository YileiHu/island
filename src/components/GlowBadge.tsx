import type { CSSProperties, ReactNode } from "react";
import Badge from "./Badge";

export interface GlowBadgePalette {
  /** Readable text colour (e.g. the tag palette's `name`). */
  name: string;
  /** Base colour for background/glow (e.g. the tag palette's `bar`). */
  bar: string;
}

interface GlowBadgeProps {
  children: ReactNode;
  /** Shared glow treatment for accent highlights and warning attention. */
  tone?: "accent" | "warning";
  /** 0..1; controls background alpha and glow radius. Defaults to 0.35. */
  intensity?: number;
  /** “Nothing backs this yet”: faded ink without glow. */
  muted?: boolean;
  /** Category colour; overrides `tone`. Reserved for fixed scales such as grades. */
  palette?: GlowBadgePalette;
  title?: string;
  className?: string;
}

const TONES = {
  accent: {
    text: "var(--accent-text)",
    rgb: "var(--accent-rgb)",
  },
  warning: {
    text: "rgb(var(--warning))",
    rgb: "var(--warning)",
  },
} as const;

export default function GlowBadge({
  children,
  tone = "accent",
  intensity = 0.35,
  muted = false,
  palette,
  title,
  className = "",
}: GlowBadgeProps) {
  const toneColors = TONES[tone];
  const strength = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0.35;
  const ink = palette?.name ?? toneColors.text;
  const tint = palette?.bar ?? `rgb(${toneColors.rgb})`;
  const style: CSSProperties = {
    color: ink,
    ...(muted ? {
      opacity: 0.5,
      backgroundColor: "color-mix(in srgb, currentColor 10%, transparent)",
      backgroundImage: "none",
    } : {
      backgroundColor: `color-mix(in srgb, ${tint} ${12 + strength * 14}%, transparent)`,
      filter: `drop-shadow(0 0 ${1 + strength * 4}px color-mix(in srgb, ${tint} ${5 + strength * 24}%, transparent))`,
    }),
  };

  return (
    <Badge
      variant="outline"
      className={`shrink-0 transition-[filter,color] duration-base ${className}`}
      style={style}
      title={title}
      aria-label={title}
    >
      {children}
    </Badge>
  );
}
