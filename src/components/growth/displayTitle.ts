/**
 * Display-title typography for the growth module: Orbitron covers Latin and
 * digits, Glow Sans SC covers CJK (Orbitron has no CJK glyphs) — its squared
 * geometry matches Orbitron — and the interface sans catches anything neither
 * covers (arrows, some symbols). Unlike `GRADE_MARK_FONT_FAMILY`, the fallback
 * is not the heavier Arial Black, so an unsupported symbol stays in the same
 * face as the surrounding text.
 *
 * Glowing titles use GrowthDisplayTitle. The season hero has its own serif pair.
 */
export const DISPLAY_TITLE_FONT_FAMILY =
  '"Grade Display", "Glow Sans SC", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

// Engraved serif pair: Cinzel for Latin and digits, Source Han Serif CN for CJK.
// The season hero wears it alongside the metalwork; the today page's diary title
// uses the same pair as the day's editorial headline (without the hero shadow).
export const ENGRAVED_FONT = '"Cinzel", "Source Han Serif CN", serif';
export const seasonTitleStyle = {
  fontFamily: ENGRAVED_FONT,
  textShadow: "0 1px 2px light-dark(rgb(var(--c-overlay) / 0.12), rgb(var(--c-overlay) / 0.48))",
};

export type DisplayTitleTier = "s" | "l" | "xl";

interface DisplayTitleTierSpec {
  /** Size, weight, leading, tracking and figures owned by the tier. */
  className: string;
  /** Blur radii of the tight core and the wide halo, in px. */
  core: number;
  halo: number;
  /** Opacity of the wide halo; the 64px tier needs a softer edge. */
  haloAlpha: number;
}

/**
 * One tier per title level:
 * - `s`  — 20px card title: Today's season card, artifact / challenge headers
 * - `l`  — 32px main title: capability name and separator,
 *          diary year
 * - `xl` — 64px page anchor: chronicle year, capability hero grade letter
 * Glow radii grow sublinearly with the tier, and XL drops the wide halo's
 * opacity so a 64px glyph doesn't sit inside a coloured cloud.
 */
const DISPLAY_TITLE_TIERS: Record<DisplayTitleTier, DisplayTitleTierSpec> = {
  s: {
    className: "text-[20px] font-semibold leading-tight tabular-nums",
    core: 5,
    halo: 10,
    haloAlpha: 0.45,
  },
  l: {
    className: "text-[32px] font-semibold leading-[1.1] tabular-nums",
    core: 6,
    halo: 12,
    haloAlpha: 0.45,
  },
  xl: {
    className: "text-[64px] font-black leading-none tracking-[0.04em] tabular-nums",
    core: 7,
    halo: 15,
    haloAlpha: 0.3,
  },
};

export function displayTitleTierClass(tier: DisplayTitleTier): string {
  return DISPLAY_TITLE_TIERS[tier].className;
}

/** Font + glow, always together. Callers add colour and layout only. */
export function displayTitleStyle(
  glowColor: string,
  tier: DisplayTitleTier,
): {
  fontFamily: string;
  filter: string;
} {
  const { core, halo, haloAlpha } = DISPLAY_TITLE_TIERS[tier];
  return {
    fontFamily: DISPLAY_TITLE_FONT_FAMILY,
    filter: `drop-shadow(0 0 ${core}px color-mix(in srgb, ${glowColor} 78%, transparent)) drop-shadow(0 0 ${halo}px color-mix(in srgb, ${glowColor} ${Math.round(haloAlpha * 100)}%, transparent))`,
  };
}
