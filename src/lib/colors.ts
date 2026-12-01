export interface PaletteColor {
  bar: string;
  name: string;
  bg: string;
  // Section/group header wash — stronger in light mode so it stays visible
  tint: string;
}

// `name` (foreground), `bg` (chip wash) and `tint` (header wash) are
// mode-aware: the first color in light-dark() applies under data-mode="light",
// the second in dark mode. The bar color is solid and works on both surfaces.
const tint = (r: number, g: number, b: number) =>
  `light-dark(rgba(${r}, ${g}, ${b}, 0.16), rgba(${r}, ${g}, ${b}, 0.094))`;

export const PALETTE: readonly PaletteColor[] = [
  {
    bar: "#c75b4a",
    name: "light-dark(#a8483a, #d4846e)",
    bg: "light-dark(rgba(199, 91, 74, 0.14), rgba(199, 91, 74, 0.08))",
    tint: tint(199, 91, 74),
  },
  {
    bar: "#c4a43e",
    name: "light-dark(#8f7520, #d4b85a)",
    bg: "light-dark(rgba(196, 164, 62, 0.16), rgba(196, 164, 62, 0.08))",
    tint: tint(196, 164, 62),
  },
  {
    bar: "#5b7fa5",
    name: "light-dark(#40617f, #7a9db8)",
    bg: "light-dark(rgba(91, 127, 165, 0.14), rgba(91, 127, 165, 0.08))",
    tint: tint(91, 127, 165),
  },
  {
    bar: "#6b8e5a",
    name: "light-dark(#4d6b3d, #8aa878)",
    bg: "light-dark(rgba(107, 142, 90, 0.14), rgba(107, 142, 90, 0.08))",
    tint: tint(107, 142, 90),
  },
];

export function hashColor(s: string): PaletteColor {
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) - hash) + s.charCodeAt(i);
    hash |= 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

export type TagColorKey = "brick" | "gold" | "blue" | "green" | "violet" | "teal" | "pink" | "slate";

export interface TagColorOption extends PaletteColor {
  key: TagColorKey;
}

export const TAG_COLORS: readonly TagColorOption[] = [
  { key: "brick", ...PALETTE[0] },
  { key: "gold", ...PALETTE[1] },
  { key: "blue", ...PALETTE[2] },
  { key: "green", ...PALETTE[3] },
  { key: "violet", bar: "#8a6fb0", name: "light-dark(#6b5290, #a68cc6)", bg: "light-dark(rgba(138, 111, 176, 0.14), rgba(138, 111, 176, 0.08))", tint: tint(138, 111, 176) },
  { key: "teal", bar: "#4f8f87", name: "light-dark(#37766f, #74ada5)", bg: "light-dark(rgba(79, 143, 135, 0.14), rgba(79, 143, 135, 0.08))", tint: tint(79, 143, 135) },
  { key: "pink", bar: "#b06a8e", name: "light-dark(#914f73, #c98dab)", bg: "light-dark(rgba(176, 106, 142, 0.14), rgba(176, 106, 142, 0.08))", tint: tint(176, 106, 142) },
  { key: "slate", bar: "#6f7f95", name: "light-dark(#526276, #93a3b8)", bg: "light-dark(rgba(111, 127, 149, 0.14), rgba(111, 127, 149, 0.08))", tint: tint(111, 127, 149) },
];

export function tagColor(key: TagColorKey): TagColorOption {
  return TAG_COLORS.find((c) => c.key === key) ?? TAG_COLORS[0];
}

/** Stable grade palette shared by the radar and level indicators. */
export const GRADE_COLOR_KEYS: Record<string, TagColorKey> = {
  C: "green",
  B: "blue",
  A: "violet",
  S: "gold",
  SS: "brick",
};

/**
 * SSS 至高天 is the one deliberate exception: a near-black core wrapped in a
 * rainbow outline. The solid palette is the fallback for surfaces that cannot
 * use the special treatment; grade marks, the radar and the level bar each
 * special-case the rainbow themselves.
 */
export const SOVEREIGN_FILL = "#0b0b0d";
export const SOVEREIGN_LETTER = "#ffffff";
/**
 * SSS glyph halo: a black halo around the white letter in light mode and the
 * white glow in dark mode. Shared so the 64px grade letter and the capability
 * name in the same card keep exactly the same glow.
 */
export const SOVEREIGN_TEXT_SHADOW =
  `0 0 3px light-dark(${SOVEREIGN_FILL}dd, ${SOVEREIGN_LETTER}cc), 0 0 9px light-dark(${SOVEREIGN_FILL}77, ${SOVEREIGN_LETTER}55)`;
/** Shared stop sequence for SVG gradients and the CSS conic border. */
export const SOVEREIGN_RAINBOW_STOPS = [
  ["0%", "#ff5f6d"],
  ["25%", "#ffc371"],
  ["50%", "#4ade80"],
  ["75%", "#60a5fa"],
  ["100%", "#c084fc"],
] as const;
export const SOVEREIGN_RAINBOW_CONIC =
  "conic-gradient(from 210deg, #ff5f6d 0%, #ffc371 25%, #4ade80 50%, #60a5fa 75%, #c084fc 87%, #ff5f6d 100%)";
/** Linear variant for filled shapes; avoids the visible conic centre. */
export const SOVEREIGN_RAINBOW_LINEAR =
  "linear-gradient(110deg, #ff5f6d 0%, #ffc371 25%, #4ade80 50%, #60a5fa 75%, #c084fc 100%)";

const SOVEREIGN_GRADE_COLOR: PaletteColor = {
  bar: SOVEREIGN_FILL,
  name: "light-dark(#0b0b0d, #f5f5f7)",
  bg: "light-dark(rgba(11, 11, 13, 0.10), rgba(245, 245, 247, 0.08))",
  tint: "light-dark(rgba(11, 11, 13, 0.06), rgba(245, 245, 247, 0.05))",
};

export function gradeColor(grade: string): PaletteColor {
  if (grade === "SSS") return SOVEREIGN_GRADE_COLOR;
  return tagColor(GRADE_COLOR_KEYS[grade] ?? "green");
}

// Tags store a palette `bar` hex in the DB; anything unrecognized falls back
// to the deterministic hash color.
export function resolveTagColor(name: string, bar?: string | null): PaletteColor {
  if (bar) {
    const match = TAG_COLORS.find((c) => c.bar.toLowerCase() === bar.toLowerCase());
    if (match) return match;
  }
  return hashColor(name);
}
