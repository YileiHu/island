import type { CSSProperties, ReactNode } from "react";
import SectionCard from "../SectionCard";
import GrowthDisplayTitle from "./GrowthDisplayTitle";
import { growthCardStyle } from "./growthCardStyle";
import type { PaletteColor } from "../../lib/colors";

interface Props {
  /** Drives the wash, the 2px rim and the title glow. */
  palette: PaletteColor;
  /** Plain title; ignored when `titleSlot` is provided. */
  title?: string;
  /** Replaces the whole title row (the capability detail uses a hero layout). */
  titleSlot?: ReactNode;
  /** Badges that sit beside the title. */
  badges?: ReactNode;
  /** Optional emphasis paragraph under the title. */
  intro?: string;
  /** Tint the intro text with the palette instead of the primary colour. */
  introTinted?: boolean;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Body padding/rhythm; defaults to the shared title-card spacing. */
  bodyClassName?: string;
  /** Paint the tinted fill and the travelling rim; off when the caller paints
   *  its own background and border (the SSS card). */
  halo?: boolean;
}

/**
 * Shared head card for the three growth detail dialogs: a tinted `SectionCard`
 * with a palette-coloured rim whose highlight travels around the card, the
 * glowing display title and an optional intro strip. Everything below the
 * intro belongs to the caller, so the capability detail can keep its
 * hero/level layout inside the same shell.
 */
export default function GrowthInfoCard({
  palette,
  title,
  titleSlot,
  badges,
  intro,
  introTinted = false,
  children,
  className,
  style,
  bodyClassName = "space-y-4 p-4",
  halo = true,
}: Props) {
  const introText = intro?.trim() ?? "";
  // With the rim on, it owns the fill/border; callers only add layout style.
  const cardStyle: CSSProperties = halo
    ? { ...style, ...growthCardStyle(palette) }
    : { borderColor: palette.name, borderWidth: 2, ...style };

  return (
    <SectionCard
      title={title ?? ""}
      showHeader={false}
      tintColor={palette}
      tintScope="full"
      className={`relative isolate${halo ? " growth-shine-border" : ""} ${className ?? ""}`}
      bodyClassName={bodyClassName}
      style={cardStyle}
    >
      {titleSlot ?? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <GrowthDisplayTitle
            tier="s"
            glowColor={palette.bar}
            className="min-w-0 max-w-full break-words text-primary"
          >
            {title}
          </GrowthDisplayTitle>
          {badges}
        </div>
      )}
      {introText ? (
        <p
          className="whitespace-pre-wrap break-words border-l-2 pl-3 text-body leading-relaxed text-primary"
          style={{
            borderColor: palette.bar,
            ...(introTinted ? { color: palette.name } : null),
          }}
        >
          {introText}
        </p>
      ) : null}
      {children}
    </SectionCard>
  );
}
