import type { CSSProperties, ReactNode } from "react";
import {
  displayTitleStyle,
  displayTitleTierClass,
  type DisplayTitleTier,
} from "../lib/displayTitle";

type TitleTag = "h1" | "h2" | "h3" | "h4" | "span" | "div";

interface Props {
  children: ReactNode;
  /** Owns size, weight, leading, tracking, tabular-nums and glow radii. */
  tier: DisplayTitleTier;
  /** Colour of the glyph halo — the surrounding season, grade or accent. */
  glowColor: string;
  as?: TitleTag;
  /** Colour and layout only (e.g. text-primary, line-clamp-2, break-words). */
  className?: string;
  /** Font, tier typography and glow are owned by the component. */
  style?: Omit<
    CSSProperties,
    | "fontFamily"
    | "filter"
    | "textShadow"
    | "fontSize"
    | "fontWeight"
    | "lineHeight"
    | "letterSpacing"
    | "fontVariantNumeric"
  >;
  title?: string;
  /** Decorative fragments (e.g. the separator in the capability header). */
  ariaHidden?: boolean;
}

/**
 * Display title shared by growth headers and the changelog. Cinzel, Source
 * Han Serif CN, the tier typography and the glyph-shaped glow always ship as
 * one unit; only designated titles (season cards/hero, diary and chronicle
 * years, capability / artifact / challenge detail headers, changelog versions)
 * use it.
 */
export default function DisplayTitle({
  children,
  tier,
  glowColor,
  as: Tag = "h3",
  className = "",
  style,
  title,
  ariaHidden,
}: Props) {
  return (
    <Tag
      className={`${displayTitleTierClass(tier)} ${className}`.trim()}
      data-tooltip={title}
      aria-hidden={ariaHidden || undefined}
      style={{ ...displayTitleStyle(glowColor, tier), ...style }}
    >
      {children}
    </Tag>
  );
}
