import type { GrowthSeasonRankTier } from "../shared/models";
import { SEASON_RANKS } from "../shared/seasonRank";
import { rgbaFromHex } from "../shared/themeColor";

export interface PaletteColor {
  bar: string;
  name: string;
  bg: string;
  // Section/group header wash.
  tint: string;
}

// `name` (foreground), `bg` (chip wash) and `tint` (header wash) are
// mode-aware: the first color in light-dark() applies under data-mode="light",
// the second in dark mode. The bar color is solid and works on both surfaces.
const tint = (r: number, g: number, b: number) =>
  `light-dark(rgba(${r}, ${g}, ${b}, 0.16), rgba(${r}, ${g}, ${b}, 0.094))`;

export type TagColorKey = "brick" | "gold" | "blue" | "green" | "violet" | "teal" | "pink" | "slate";

export interface TagColorOption extends PaletteColor {
  key: TagColorKey;
}

function paletteColor(bar: string, light: string, dark: string, lightBg = 0.14): PaletteColor {
  const wash = (day: number, night: number) =>
    `light-dark(${rgbaFromHex(bar, day)}, ${rgbaFromHex(bar, night)})`;
  return {
    bar,
    name: `light-dark(${light}, ${dark})`,
    bg: wash(lightBg, 0.08),
    tint: wash(0.16, 0.094),
  };
}

function swatch(key: TagColorKey, bar: string, light: string, dark: string): TagColorOption {
  return {
    key,
    ...paletteColor(bar, light, dark),
    tint: `light-dark(${rgbaFromHex(bar, 0.19)}, ${rgbaFromHex(bar, 0.23)})`,
  };
}

export const TAG_COLORS: readonly TagColorOption[] = [
  swatch("brick", "#b65439", "#87361f", "#f5a78a"),
  swatch("gold", "#bf872f", "#734a12", "#edc17a"),
  swatch("blue", "#506fa6", "#2f4c79", "#a9c6fa"),
  swatch("green", "#65834b", "#3c592d", "#b2d59a"),
  swatch("violet", "#8d69ab", "#61417d", "#d4b5f1"),
  swatch("teal", "#338d90", "#205c60", "#8ed6d5"),
  swatch("pink", "#b04e69", "#80334c", "#f0a6bd"),
  swatch("slate", "#777581", "#4d4b58", "#c7c4d2"),
];

// Keep the original four automatic slots so names retain their hue.
export const PALETTE: readonly PaletteColor[] = TAG_COLORS.slice(0, 4);

export function hashColor(s: string): PaletteColor {
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash) + s.charCodeAt(i);
    hash |= 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

// Older collections persist the swatch hex rather than the domain key.
const legacyKeys = new Map<string, TagColorKey>([
  ["#c75b4a", "brick"],
  ["#c4a43e", "gold"],
  ["#5b7fa5", "blue"],
  ["#6b8e5a", "green"],
  ["#8a6fb0", "violet"],
  ["#4f8f87", "teal"],
  ["#b06a8e", "pink"],
  ["#6f7f95", "slate"],
]);

export function findTagColor(bar?: string | null): TagColorOption | undefined {
  if (typeof bar !== "string" || !bar) return undefined;
  const hex = bar.toLowerCase();
  const legacy = legacyKeys.get(hex);
  return TAG_COLORS.find((color) => color.bar === hex || color.key === legacy);
}

export function collectionColor(bar?: string | null): TagColorOption {
  return findTagColor(bar) ?? tagColor("blue");
}

export function tagColor(key: TagColorKey): TagColorOption {
  return TAG_COLORS.find((c) => c.key === key) ?? TAG_COLORS[0];
}

/**
 * Genesis rank accent. Aquamarine is rank-only, so it stays out of TAG_COLORS
 * and never shows up as a tag or theme choice.
 */
export const GENESIS_COLOR: PaletteColor = {
  bar: "#7fffd4",
  name: "light-dark(#1f8b73, #7fffd4)",
  bg: "light-dark(rgba(127, 255, 212, 0.16), rgba(127, 255, 212, 0.08))",
  tint: tint(127, 255, 212),
};

export interface SeasonRankColor extends PaletteColor {
  /**
   * Halo for the badge artwork and the display titles. Same as `bar` on every
   * tier but Diamond: its near-white accent has to become a steel blue in
   * light mode, otherwise the glow disappears into the card.
   */
  glow: string;
}

/**
 * One accent per season tier, taken from the badge artwork so the glow and the
 * progress rail agree with the picture: Bronze copper, Silver warm pewter, Gold,
 * Emerald, Diamond white crystal, Radium rose violet, Genesis aquamarine.
 *
 * `rainbow` is a legacy key — the artwork and this accent are violet, and the
 * rainbow treatment stays reserved for the SSS grade, so don't "fix" it into an
 * actual rainbow.
 *
 * `bar` must stay readable on both a light card and the dark plate inside the
 * badge frame; that is why Diamond carries a pale ice blue rather than pure
 * white. `name` (text) and `glow` (halo) carry the mode-aware half.
 */
const seasonRankAccent = (
  bar: string,
  name: string,
  [r, g, b]: [number, number, number],
  glow: string = bar,
): SeasonRankColor => ({
  bar,
  glow,
  name,
  bg: `light-dark(rgba(${r}, ${g}, ${b}, 0.14), rgba(${r}, ${g}, ${b}, 0.08))`,
  tint: tint(r, g, b),
});

export const SEASON_RANK_COLORS: Record<GrowthSeasonRankTier, SeasonRankColor> = {
  bronze: seasonRankAccent("#c75b4a", "light-dark(#a8483a, #d4846e)", [199, 91, 74]),
  silver: seasonRankAccent("#a29892", "light-dark(#6b625e, #c9bfb9)", [162, 152, 146]),
  gold: seasonRankAccent("#d98f23", "light-dark(#975a0e, #f3ba54)", [217, 143, 35]),
  emerald: seasonRankAccent("#1f7158", "light-dark(#145d45, #4ead93)", [31, 113, 88]),
  diamond: seasonRankAccent(
    "#a9c6dd",
    "light-dark(#4d6478, #e8f2fb)",
    [169, 198, 221],
    "light-dark(#8ea9bf, #e8f2fb)",
  ),
  rainbow: seasonRankAccent("#916387", "light-dark(#754e6e, #c596bf)", [145, 99, 135]),
  radium: { ...GENESIS_COLOR, glow: GENESIS_COLOR.bar },
};

/** Accent for the tier at `index` in `SEASON_RANKS`; out of range clamps to Bronze. */
export function seasonRankColor(index: number): SeasonRankColor {
  return SEASON_RANK_COLORS[(SEASON_RANKS[index] ?? SEASON_RANKS[0]).key];
}

/** Stable grade palette shared by the radar and level indicators. */
const gradeColors = new Map<string, PaletteColor>([
  ["C", paletteColor("#6b8e5a", "#4d6b3d", "#8aa878")],
  ["B", paletteColor("#5b7fa5", "#40617f", "#7a9db8")],
  ["A", paletteColor("#8a6fb0", "#6b5290", "#a68cc6")],
  ["S", paletteColor("#c4a43e", "#8f7520", "#d4b85a", 0.16)],
  ["SS", paletteColor("#c75b4a", "#a8483a", "#d4846e")],
]);

/**
 * SSS uses dark lettering on a rainbow brush and a dark core on the radar.
 */
export const SSS_FILL = "#0b0b0d";
export const SSS_LETTER = "#ffffff";
/**
 * SSS glyph halo for the small naked grade letters: a black halo around the
 * white letter in light mode and the white glow in dark mode. The 64px hero
 * letter and the capability name use the display-title glow instead.
 */
export const SSS_TEXT_SHADOW =
  `0 0 3px light-dark(${SSS_FILL}dd, ${SSS_LETTER}cc), 0 0 9px light-dark(${SSS_FILL}77, ${SSS_LETTER}55)`;
/** Shared stop sequence for the radar ring and grade badge. */
export const SSS_RAINBOW_STOPS = [
  ["0%", "#ff5f6d"],
  ["25%", "#ffc371"],
  ["50%", "#4ade80"],
  ["75%", "#60a5fa"],
  ["100%", "#c084fc"],
] as const;

const SSS_GRADE_COLOR: PaletteColor = {
  bar: SSS_FILL,
  name: "light-dark(#0b0b0d, #f5f5f7)",
  bg: "light-dark(rgba(11, 11, 13, 0.10), rgba(245, 245, 247, 0.08))",
  tint: "light-dark(rgba(11, 11, 13, 0.06), rgba(245, 245, 247, 0.05))",
};

export function gradeColor(grade: string): PaletteColor {
  if (grade === "SSS") return SSS_GRADE_COLOR;
  return gradeColors.get(grade) ?? gradeColors.get("C")!;
}

// Tags store a palette `bar` hex in the DB; anything unrecognized falls back
// to the deterministic hash color.
export function resolveTagColor(name: string, bar?: string | null): PaletteColor {
  return findTagColor(bar) ?? hashColor(name);
}
