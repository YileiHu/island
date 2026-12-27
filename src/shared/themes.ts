// Theme data + authoring factory. Lives in shared/ because the main process
// needs the same base color for the native window surface (the renderer alone
// used to know the palette, which made the first paint and the window border
// fall back to a hard-coded gray).
//
// A theme declares the modes it supports; omitting a mode means "not supported"
// and the app pins itself to a supported one (see resolveAppearance). That is
// what lets a Black-Ops-style dark-only theme exist without inventing a light
// palette nobody wants.
//
// Adding a theme: call theme({...}) with an accent and, ideally, nothing else —
// the factory derives surfaces from the accent's hue plus a ramp preset. Pass
// dark/light blocks only to override individual tokens.

import {
  contrastRatio,
  hexToOklch,
  isHexColor,
  oklchToHex,
  rgbaFromHex,
  rgbTriplet,
  shiftLightness,
} from "./themeColor";
import type { DecorationLevel, StartupAppearance } from "./models";
import { normalizeMaterial, normalizeThemeFx, type ThemeMaterial, type ThemeFx } from "./themeEffects";
import { MD_PALETTES, type ThemeMdPalette } from "./mdPalettes";

export type ColorModeName = "dark" | "light";


/** The color_mode setting: an explicit mode or "follow the system". */
export type ModeSetting = ColorModeName | "system";

export interface SurfacePalette {
  base: string;
  surface: string;
  elevated: string;
  hover: string;
  tint: string;
  overlay: string;
  primary: string;
  secondary: string;
  tertiary: string;
  muted: string;
  faint: string;
  line: string;
  strong: string;
}

export interface ThemeVariant {
  onAccent: string;
  accent2Text: string;
  primaryHover: string;
  primaryMuted: string;
  primaryText: string;
  primaryBorder: string;
  surfaces: SurfacePalette;
  /** Shares the page ramp by default. Only scoped chrome overrides differ. */
  chrome: SurfacePalette;
}

/** Corner radii (px) for the shared radius tokens; themes may override all. */
export interface ThemeRadius {
  chip: number;
  control: number;
  card: number;
  pill: number;
  segment: number;
}

export const DEFAULT_RADIUS: ThemeRadius = {
  chip: 4,
  control: 8,
  card: 12,
  pill: 9999,
  segment: 5,
};


export interface ThemeDef {
  id: string;
  name: string;
  nameEn: string;
  /** Accent hex — drives --accent and, when derived, the whole neutral cast. */
  accent: string;
  /** Independent emphasis for dates, location flashes and beacon light. */
  emphasis: string;
  /** Optional second accent for decorative highlights (see design doc). */
  accent2?: string;
  /**
   * Draw the settings swatch as a 75/25 accent + accent2 split. Opt-in, not
   * implied by a decorative accent2.
   */
  duotone: boolean;
  /** Optional text colour for primary buttons; defaults to the variant primaryText. */
  primaryButtonText?: string;
  /** Optional primary-button text colour on hover/press; defaults to primaryButtonText. */
  primaryButtonHoverText?: string;
  /** Modes this theme actually ships. At least one. */
  modes: readonly ColorModeName[];
  dark?: ThemeVariant;
  light?: ThemeVariant;
  material: ThemeMaterial;
  /** Artwork and interaction textures. */
  fx?: ThemeFx;
  /** Note heading/bold colours used when md_colors_follow_theme is on. */
  mdPalette?: ThemeMdPalette;
  /** Corner radii for --radius-chip/control/card/pill/segment. */
  radius: ThemeRadius;

}

export const DEFAULT_THEME_ID = "graphite";

// ---- Authoring API -------------------------------------------------------

export type ThemeRamp = "soft" | "normal" | "punchy" | "ink";

export interface NeutralSeed {
  /** Degrees; defaults to the accent's hue so neutrals carry its temperature. */
  hue?: number;
  /** 0 = pure gray. 0.01–0.02 reads as "tinted charcoal". */
  chroma?: number;
}

type VariantSeed = Partial<Omit<ThemeVariant, "surfaces" | "chrome">> & {
  surfaces?: Partial<SurfacePalette>;
  chrome?: Partial<SurfacePalette>;
};

export interface ThemeSeed {
  id: string;
  name: string;
  nameEn: string;
  accent: string;
  /** Contrast colour for selected rows and data-viz accents; defaults to the accent. */
  emphasis?: string;
  accent2?: string;
  /** Draw the settings swatch as a 75/25 accent + accent2 split; default off. */
  duotone?: boolean;
  /** Text colour for primary buttons; defaults to the variant primaryText. */
  primaryButtonText?: string;
  /** Text colour for primary buttons on hover/press; defaults to primaryButtonText. */
  primaryButtonHoverText?: string;
  /** Authoring intent; the factory only materializes the declared modes. */
  mode: ColorModeName | "both";
  neutral?: NeutralSeed | Partial<Record<ColorModeName, NeutralSeed>>;
  ramp?: ThemeRamp;
  /** Optional dark canvas lightness. The other surfaces follow at fixed intervals. */
  darkBase?: number;
  material?: ThemeMaterial;
  /** Decoration layer; omitted means a flat theme. */
  fx?: ThemeFx;
  /** Corner radii override; omitted keeps DEFAULT_RADIUS. */
  radius?: Partial<ThemeRadius>;

  dark?: VariantSeed;
  light?: VariantSeed;
}

type RampSteps = {
  base: number;
  surface: number;
  elevated: number;
  hover: number;
  line: number;
  strong: number;
};

// OKLCH lightness ladders. Built-ins share the soft spacing.
const DARK_RAMP: Record<ThemeRamp, RampSteps> = {
  soft: { base: 0.175, surface: 0.225, elevated: 0.275, hover: 0.335, line: 0.255, strong: 0.355 },
  normal: { base: 0.14, surface: 0.2, elevated: 0.255, hover: 0.32, line: 0.245, strong: 0.335 },
  punchy: { base: 0.11, surface: 0.165, elevated: 0.225, hover: 0.295, line: 0.205, strong: 0.3 },
  ink: { base: 0.075, surface: 0.12, elevated: 0.175, hover: 0.245, line: 0.155, strong: 0.235 },
};

const LIGHT_RAMP: Record<ThemeRamp, RampSteps> = {
  soft: { base: 0.962, surface: 0.982, elevated: 0.993, hover: 0.937, line: 0.917, strong: 0.86 },
  normal: { base: 0.956, surface: 0.980, elevated: 0.993, hover: 0.928, line: 0.908, strong: 0.845 },
  punchy: { base: 0.95, surface: 0.978, elevated: 0.993, hover: 0.918, line: 0.896, strong: 0.83 },
  ink: { base: 0.944, surface: 0.976, elevated: 0.993, hover: 0.91, line: 0.886, strong: 0.815 },
};

const DARK_TEXT = { primary: 0.92, secondary: 0.85, tertiary: 0.7, muted: 0.6, faint: 0.43 };
const LIGHT_TEXT = { primary: 0.23, secondary: 0.38, tertiary: 0.47, muted: 0.535, faint: 0.73 };

const DEFAULT_NEUTRAL_CHROMA = 0.010;

function neutralFor(seed: ThemeSeed, mode: ColorModeName): Required<NeutralSeed> {
  const accentHue = hexToOklch(seed.accent).h;
  const raw = seed.neutral;
  const scoped =
    raw && !("hue" in raw) && !("chroma" in raw)
      ? (raw as Partial<Record<ColorModeName, NeutralSeed>>)[mode]
      : (raw as NeutralSeed | undefined);
  return {
    hue: scoped?.hue ?? accentHue,
    chroma: scoped?.chroma ?? DEFAULT_NEUTRAL_CHROMA,
  };
}

// Ordered markers carry information. Derive an ink of the same hue and
// check the actual sRGB result after gamut mapping, including chrome overrides.
function secondaryInk(color: string, dark: boolean, palettes: SurfacePalette[]): string {
  const backgrounds = palettes.flatMap(({ base, surface, elevated }) =>
    [base, surface, elevated].map(channelsHex));
  const { c, h } = hexToOklch(color);
  for (let i = 0; i <= 50; i++) {
    const l = dark ? Math.min(1, 0.74 + i / 100) : Math.max(0, 0.48 - i / 100);
    const ink = oklchToHex(l, c, h);
    if (backgrounds.every(bg => contrastRatio(ink, bg) >= 4.5)) return ink;
  }
  throw new Error("No legible secondary ink for " + color);
}

function buildVariant(mode: ColorModeName, seed: ThemeSeed): ThemeVariant {
  const { accent, ramp = "soft" } = seed;
  const dark = mode === "dark";
  const neutral = neutralFor(seed, mode);
  const tone = (lightness: number, chromaScale: number): string =>
    rgbTriplet(oklchToHex(lightness, neutral.chroma * chromaScale, neutral.hue));
  const r = dark ? DARK_RAMP[ramp] : LIGHT_RAMP[ramp];
  const offset = dark ? (seed.darkBase ?? r.base) - r.base : 0;
  const text = dark ? DARK_TEXT : LIGHT_TEXT;
  const overlay = dark ? "0 0 0" : tone(0.1, 0.5);
  const { surfaces: page, chrome, accent2Text, ...overrides } = seed[mode] ?? {};

  // Use one neutral hue throughout. In light mode the paper loses chroma
  // as it approaches white, so even the warmest theme has quiet cards.
  const surfaces: SurfacePalette = {
    base: tone(r.base + offset, dark ? 0.72 : 0.48),
    surface: tone(r.surface + offset, dark ? 0.78 : 0.28),
    elevated: tone(r.elevated + offset, dark ? 0.82 : 0.14),
    hover: tone(r.hover + offset, dark ? 0.86 : 0.55),
    tint: dark ? "255 255 255" : overlay,
    overlay,
    primary: tone(text.primary, dark ? 0.55 : 0.35),
    secondary: tone(text.secondary, dark ? 0.55 : 0.35),
    tertiary: tone(text.tertiary, dark ? 0.6 : 0.4),
    muted: tone(text.muted, dark ? 0.6 : 0.4),
    faint: tone(text.faint, dark ? 0.6 : 0.4),
    line: tone(r.line + offset, dark ? 0.8 : 0.44),
    strong: tone(r.strong + offset, dark ? 0.8 : 0.44),
    ...page,
  };

  const accentL = hexToOklch(accent).l;
  // Accent text must read on the page without turning white: aim for a fixed
  // lightness band instead of a fixed offset from a possibly-bright accent.
  const textTarget =
    mode === "dark"
      ? Math.min(0.88, Math.max(0.72, accentL + 0.2))
      : Math.min(0.55, Math.max(0.3, accentL - 0.2));

  // Prefer the theme's own ink when white can't carry small text.
  const ink = channelsHex(tone(0.15, 0.35));
  const onAccent = contrastRatio(accent, "#ffffff") >= 4.5 ? "#ffffff"
    : contrastRatio(accent, ink) >= 4.5 ? ink : "#000000";

  const chromePalette = { ...surfaces, ...chrome };
  return {
    onAccent,
    accent2Text: accent2Text ?? secondaryInk(seed.accent2 ?? accent, dark, [surfaces, chromePalette]),
    primaryHover: shiftLightness(accent, mode === "dark" ? -0.05 : -0.06),
    primaryMuted: rgbaFromHex(accent, mode === "dark" ? 0.15 : 0.12),
    primaryText: shiftLightness(accent, textTarget - accentL, 0.9),
    primaryBorder: rgbaFromHex(accent, mode === "dark" ? 0.3 : 0.35),
    ...overrides,
    surfaces,
    chrome: chromePalette,
  };
}

export function theme(seed: ThemeSeed): ThemeDef {
  if (seed.darkBase !== undefined && (!Number.isFinite(seed.darkBase) || seed.darkBase < 0.075 || seed.darkBase > 0.22)) {
    throw new Error(`theme "${seed.id}": darkBase must be between 0.075 and 0.22`);
  }
  if (!isHexColor(seed.accent)) throw new Error(`theme "${seed.id}": invalid accent ${seed.accent}`);
  if (seed.accent2 !== undefined && !isHexColor(seed.accent2)) {
    throw new Error(`theme "${seed.id}": invalid accent2 ${seed.accent2}`);
  }
  if (seed.emphasis && !isHexColor(seed.emphasis)) {
    throw new Error(`theme "${seed.id}": invalid emphasis ${seed.emphasis}`);
  }
  if (seed.primaryButtonText && !isHexColor(seed.primaryButtonText)) {
    throw new Error(`theme "${seed.id}": invalid primaryButtonText ${seed.primaryButtonText}`);
  }
  if (seed.primaryButtonHoverText && !isHexColor(seed.primaryButtonHoverText)) {
    throw new Error(`theme "${seed.id}": invalid primaryButtonHoverText ${seed.primaryButtonHoverText}`);
  }
  for (const [key, value] of Object.entries(seed.radius ?? {})) {
    if (!Number.isFinite(value) || (value as number) < 0) {
      throw new Error(`theme "${seed.id}": invalid radius ${key} ${String(value)}`);
    }
  }

  const modes: ColorModeName[] = seed.mode === "both" ? ["dark", "light"] : [seed.mode];
  const def: ThemeDef = {
    id: seed.id,
    name: seed.name,
    nameEn: seed.nameEn,
    accent: seed.accent,
    emphasis: seed.emphasis ?? seed.accent,
    accent2: seed.accent2,
    duotone: seed.duotone ?? false,
    primaryButtonText: seed.primaryButtonText,
    primaryButtonHoverText: seed.primaryButtonHoverText,
    modes,
    material: normalizeMaterial(seed.material),
    fx: normalizeThemeFx(seed.fx),
    mdPalette: MD_PALETTES[seed.id],
    radius: { ...DEFAULT_RADIUS, ...seed.radius },
  };
  if (modes.includes("dark")) def.dark = buildVariant("dark", seed);
  if (modes.includes("light")) def.light = buildVariant("light", seed);
  return def;
}

// Built-in pairs share one quiet upper-right wash, opposite the main artwork.
// Emphasis remains independently overridable for dates and reference marks.
function pairedTheme({ wash, ...seed }: ThemeSeed & { accent2: string; wash: number }): ThemeDef {
  return theme({
    ...seed,
    duotone: true,
    emphasis: seed.emphasis ?? seed.accent2,
    fx: {
      ...seed.fx,
      bloom: seed.fx?.bloom ?? (wash ? { color: seed.accent2, opacity: wash, x: 94, y: 8, size: 62, aspect: 0.9 } : undefined),
    },
  });
}

export const themes: readonly ThemeDef[] = [
  pairedTheme({
    mode: "both",
    id: "champagne",
    wash: 0.035,
    material: { chrome: "duotone" },
    name: "香槟金",
    nameEn: "Champagne",
    accent: "#a38765",
    accent2: "#638885",
    neutral: { hue: 72, chroma: 0.007 },
    darkBase: 0.18,
    fx: {
      pattern: { kind: "silk" },
    },
    dark: { primaryText: "#e5d0b2" },
    light: { primaryText: "#6c5136" },
  }),
  pairedTheme({
    mode: "both",
    id: "vermilion",
    wash: 0.035,
    name: "脉冲",
    nameEn: "Pulse",
    accent: "#c65343",
    accent2: "#568b87",
    neutral: { hue: 39, chroma: 0.013 },
    darkBase: 0.181,
    fx: {
      pattern: { kind: "pulse" },
    },
    dark: { primaryText: "#ffb4a2" },
    light: { primaryText: "#8b3225" },
  }),
  pairedTheme({
    mode: "both",
    id: "rose",
    wash: 0.045,
    material: { chrome: "duotone" },
    name: "绯霞",
    nameEn: "Rosé Dusk",
    accent: "#c47d8d",
    accent2: "#60958f",
    neutral: {
      dark: { hue: 355, chroma: 0.016 },
      light: { hue: 5, chroma: 0.018 },
    },
    darkBase: 0.185,
    fx: {
      pattern: { kind: "rose" },
    },
    dark: { primaryText: "#f1bdc8" },
    light: { primaryText: "#803c50" },
  }),
  pairedTheme({
    mode: "both",
    id: "violet",
    wash: 0.055,
    material: { chrome: "duotone" },
    name: "紫晶",
    nameEn: "Amethyst",
    accent: "#907cc4",
    accent2: "#bf88ae",
    neutral: { hue: 285, chroma: 0.019 },
    darkBase: 0.178,
    fx: {
      pattern: { kind: "amethyst" },
    },
    dark: { primaryText: "#d4c9f4" },
    light: { primaryText: "#584184" },
  }),
  pairedTheme({
    mode: "both",
    id: "sage",
    wash: 0.04,
    name: "鼠尾草",
    nameEn: "Sage",
    accent: "#729e85",
    accent2: "#c08060",
    neutral: { hue: 167, chroma: 0.017 },
    darkBase: 0.183,
    fx: {
      pattern: { kind: "foliage" },
    },
    dark: { primaryText: "#b8dfc6" },
    light: { primaryText: "#365e49" },
  }),
  pairedTheme({
    mode: "both",
    id: "mist-isle", // Keep existing selections when upgrading from Mist Isle.
    wash: 0.035,
    name: "星河",
    nameEn: "Milky Way",
    accent: "#536abd",
    accent2: "#56877e",
    emphasis: "#72b4c5",
    neutral: { hue: 268, chroma: 0.021 },
    darkBase: 0.178,
    fx: {
      pattern: { kind: "galaxy" },
    },
    dark: { primaryText: "#bdcaff" },
    light: { primaryText: "#344785" },
  }),
  pairedTheme({
    mode: "both",
    id: "graphite",
    wash: 0.04,
    material: { chrome: "duotone" },
    name: "石墨冰",
    nameEn: "Graphite Ice",
    accent: "#75889e",
    accent2: "#58add5",
    neutral: { hue: 248, chroma: 0.014 },
    darkBase: 0.18,
    fx: {
      pattern: { kind: "graphite" },
    },
    dark: { primaryText: "#c6d7e9" },
    light: { primaryText: "#40546b" },
  }),
  pairedTheme({
    mode: "both",
    id: "monochrome",
    name: "墨白",
    nameEn: "Monochrome",
    accent: "#808080",
    accent2: "#a6a6a6",
    emphasis: "#808080",
    wash: 0,
    neutral: { chroma: 0 },
    ramp: "normal",
    darkBase: 0.14,
    fx: {
      pattern: { kind: "dunes" },
    },
    dark: {
      primaryText: oklchToHex(0.97, 0, 0),
      primaryMuted: rgbaFromHex("#ffffff", 0.09),
      primaryBorder: rgbaFromHex("#ffffff", 0.2),
    },
    light: {
      primaryText: oklchToHex(0.2, 0, 0),
      primaryMuted: rgbaFromHex("#000000", 0.07),
      primaryBorder: rgbaFromHex("#000000", 0.18),
    },
  }),
];

export const THEME_IDS: readonly string[] = themes.map((t) => t.id);

// ---- Resolution ----------------------------------------------------------

export interface ResolvedAppearance {
  theme: ThemeDef;
  variant: ThemeVariant;
  /** The mode that actually applies (pinned to a supported one if needed). */
  mode: ColorModeName;
  /** Single-mode themes lock the controls even if the preference already matches. */
  pinned: boolean;
}

export function findTheme(id: string | null | undefined): ThemeDef {
  return themes.find((t) => t.id === id) ?? themes.find((t) => t.id === DEFAULT_THEME_ID) ?? themes[0];
}

export function themeVariant(themeDef: ThemeDef, mode: ColorModeName): ThemeVariant | null {
  return (mode === "dark" ? themeDef.dark : themeDef.light) ?? null;
}

export function resolveAppearance(
  themeId: string | null | undefined,
  modeSetting: ModeSetting,
  systemDark: boolean,
): ResolvedAppearance {
  const themeDef = findTheme(themeId);
  const wanted: ColorModeName = modeSetting === "system" ? (systemDark ? "dark" : "light") : modeSetting;
  const mode = themeDef.modes.includes(wanted) ? wanted : themeDef.modes[0];
  return {
    theme: themeDef,
    variant: themeVariant(themeDef, mode)!,
    mode,
    pinned: themeDef.modes.length === 1,
  };
}

export function channelsHex(value: string): string {
  const channels = value
    .split(" ")
    .map((part) => Math.max(0, Math.min(255, Math.round(Number(part)))));
  return `#${channels.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Native window base colour for an appearance (`#rrggbb`). */
export function appearanceBaseHex(appearance: ResolvedAppearance): string {
  return channelsHex(appearance.variant.surfaces.base);
}

/** Minimal palette for the native-to-renderer handoff and same-window reloads. */
export function startupPalette({ theme, variant, mode }: ResolvedAppearance, scheme: ModeSetting, decoration: DecorationLevel): StartupAppearance {
  return {
    themeId: theme.id, mode: scheme, resolvedMode: mode, decoration,
    colors: {
      "--c-base": variant.surfaces.base,
      "--c-surface": variant.surfaces.surface,
      "--c-primary": variant.surfaces.primary,
      "--c-tertiary": variant.surfaces.tertiary,
      "--accent-text": variant.primaryText,
      "--accent-2-text": variant.accent2Text,
      "--emphasis": theme.emphasis,
    },
  };
}
