import type { CSSProperties, ReactNode } from "react";

export interface GlowBadgePalette {
  /** Readable text colour (e.g. the tag palette's `name`). */
  name: string;
  /** Base colour for border/background/glow (e.g. the tag palette's `bar`). */
  bar: string;
}

interface GlowBadgeProps {
  children: ReactNode;
  /** Shared glow treatment for accent highlights and warning attention. */
  tone?: "accent" | "warning";
  /** 0..1; controls background alpha and glow radius. Defaults to 0.35. */
  intensity?: number;
  /** “Nothing backs this yet”: dashed border, transparent, 50% opacity. */
  muted?: boolean;
  /** Category colour; overrides `tone`. Reserved for fixed scales such as grades. */
  palette?: GlowBadgePalette;
  /** Border weight; defaults to the 1px class. Grade chips use 1.5px. */
  borderWidth?: number;
  title?: string;
  className?: string;
}

const TONES = {
  accent: {
    text: "var(--accent-text)",
    border: "var(--accent-border)",
    rgb: "var(--accent-rgb)",
  },
  warning: {
    text: "rgb(var(--warning))",
    border: "rgb(var(--warning) / 0.4)",
    rgb: "var(--warning)",
  },
} as const;

export default function GlowBadge({
  children,
  tone = "accent",
  intensity = 0.35,
  muted = false,
  palette,
  borderWidth,
  title,
  className = "",
}: GlowBadgeProps) {
  const toneColors = TONES[tone];
  const strength = Number.isFinite(intensity) ? Math.max(0, Math.min(1, intensity)) : 0.35;
  const baseStyle: CSSProperties = palette
    ? muted
      ? {
          color: palette.name,
          opacity: 0.5,
          borderColor: `color-mix(in srgb, ${palette.name} 42%, transparent)`,
          borderStyle: "dashed",
          backgroundColor: "transparent",
          boxShadow: "none",
        }
      : {
          color: palette.name,
          borderColor: `color-mix(in srgb, ${palette.name} 42%, transparent)`,
          backgroundColor: `color-mix(in srgb, ${palette.bar} ${(6 + strength * 25).toFixed(1)}%, transparent)`,
          boxShadow: `0 0 ${2 + strength * 11}px color-mix(in srgb, ${palette.bar} ${(5 + strength * 50).toFixed(1)}%, transparent)`,
        }
    : muted
      ? {
          color: toneColors.text,
          opacity: 0.5,
          borderColor: toneColors.border,
          borderStyle: "dashed",
          backgroundColor: "transparent",
          boxShadow: "none",
        }
      : {
          color: toneColors.text,
          borderColor: toneColors.border,
          backgroundColor: `rgb(${toneColors.rgb} / ${0.06 + strength * 0.25})`,
          boxShadow: `0 0 ${2 + strength * 11}px rgb(${toneColors.rgb} / ${
            0.05 + strength * 0.5
          })`,
        };
  const style: CSSProperties = borderWidth === undefined
    ? baseStyle
    : { ...baseStyle, borderWidth };

  return (
    <span
      className={`inline-flex h-5 flex-shrink-0 items-center justify-center gap-1 align-middle whitespace-nowrap rounded-chip border px-1.5 text-meta font-medium leading-none tabular-nums transition-[box-shadow,background-color,border-color,color] duration-200 ${className}`}
      style={style}
      title={title}
      aria-label={title}
    >
      {children}
    </span>
  );
}
