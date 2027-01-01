// Theme data + authoring factory. Lives in shared/ because the main process
// needs the same base color for the native window surface (the renderer alone
// used to know the palette, which made the first paint and the window border
// fall back to a hard-coded gray).
//
// Built-ins use pairedTheme for day and night. The general theme factory
// also supports single-mode seeds, pinned by resolveAppearance.

import {
  contrastRatio,
  hexToOklch,
  isHexColor,
  oklchToHex,
  parseHex,
  rgbaFromHex,
  rgbTriplet,
  shiftLightness,
} from "./themeColor";
import type { DecorationLevel, StartupAppearance } from "./models";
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


interface ThemeMaterial {
  chrome?: "accent" | "neutral" | "duotone";
  blur?: number;
}

function normalizeMaterial({ chrome = "accent", blur }: ThemeMaterial = {}): ThemeMaterial {
  if (chrome !== "accent" && chrome !== "neutral" && chrome !== "duotone") {
    throw new Error(`theme material: unknown chrome tint ${String(chrome)}`);
  }
  return { chrome, blur: blur === undefined ? undefined : Number.isFinite(blur) ? Math.max(0, Math.min(40, blur)) : 0 };
}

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
  /** Note ink colours used when md_colors_fixed is off. */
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

// OKLCH lightness ladders for generated surfaces.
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
    mdPalette: MD_PALETTES[seed.id],
    radius: { ...DEFAULT_RADIUS, ...seed.radius },
  };
  if (modes.includes("dark")) def.dark = buildVariant("dark", seed);
  if (modes.includes("light")) def.light = buildVariant("light", seed);
  return def;
}

// The built-in filters share their layout and keep their persisted IDs.
// Daytime papers are authored individually. Night surfaces use the OKLCH ramp.
function pairedTheme({ paper, ...seed }: Omit<ThemeSeed, "mode"> & {
  accent2: string;
  emphasis: string;
  paper: [base: string, surface: string, elevated: string];
}): ThemeDef {
  const [base, surface, elevated] = paper;
  const surfaces: Partial<SurfacePalette> = {
    base: rgbTriplet(base),
    surface: rgbTriplet(surface),
    elevated: rgbTriplet(elevated),
  };

  // Keep hover and edges darker than the chosen paper, even on warm stock.
  const body = MD_PALETTES[seed.id]?.light?.body;
  if (body) {
    const background = parseHex(base);
    const ink = parseHex(body);
    const shade = (amount: number) =>
      background.map((v, i) => Math.round(v + (ink[i] - v) * amount)).join(" ");
    surfaces.hover = shade(0.04);
    surfaces.line = shade(0.08);
    surfaces.strong = shade(0.175);
  }
  return theme({
    ...seed,
    mode: "both",
    duotone: true,
    light: {
      // Primary buttons also use the border colour as their hover fill.
      primaryBorder: rgbaFromHex(seed.accent, 0.3),
      ...seed.light,
      surfaces: { ...surfaces, ...seed.light?.surfaces },
    },
  });
}

export const themes: readonly ThemeDef[] = [
  pairedTheme({
    id: "graphite",
    name: "潮汐测站",
    nameEn: "Tide Station",
    accent: "#598894",
    accent2: "#b29c76",
    emphasis: "#b98760",
    material: { chrome: "duotone" },
    neutral: {
      dark: { hue: 217, chroma: 0.016 },
      light: { hue: 210, chroma: 0.014 },
    },
    darkBase: 0.192,
    paper: ["#e5ecee", "#f7f9f9", "#fcfdfd"],
    dark: { primaryText: "#afcdd2" },
    light: { primaryText: "#355965" },
  }),
  pairedTheme({
    id: "champagne",
    name: "琥珀灯塔",
    nameEn: "Amber Beacon",
    accent: "#a3885b",
    accent2: "#92695f",
    emphasis: "#bf985b",
    material: { chrome: "accent" },
    neutral: {
      dark: { hue: 71, chroma: 0.018 },
      light: { hue: 80, chroma: 0.021 },
    },
    darkBase: 0.205,
    paper: ["#f0e9dc", "#faf6eb", "#fefcf7"],
    dark: { primaryText: "#d9c29f" },
    light: { primaryText: "#694f2b" },
  }),
  pairedTheme({
    id: "sage",
    name: "蕨叶温室",
    nameEn: "Fern House",
    accent: "#729e85",
    accent2: "#987c8c",
    emphasis: "#b18a70",
    material: { chrome: "accent" },
    neutral: {
      dark: { hue: 167, chroma: 0.017 },
      light: { hue: 161, chroma: 0.017 },
    },
    darkBase: 0.183,
    paper: ["#e7eee9", "#f7faf6", "#fcfdfb"],
    dark: { primaryText: "#b8dfc6" },
    light: { primaryText: "#365e49" },
  }),
  pairedTheme({
    id: "vermilion",
    name: "赤帆船坞",
    nameEn: "Red Sails",
    accent: "#a66d5b",
    accent2: "#637a8c",
    emphasis: "#b09361",
    material: { chrome: "neutral" },
    neutral: {
      dark: { hue: 252, chroma: 0.009 },
      light: { hue: 244, chroma: 0.009 },
    },
    darkBase: 0.158,
    paper: ["#e6e8e9", "#faf9f7", "#fefefd"],
    dark: { primaryText: "#deb3a6" },
    light: { primaryText: "#754637" },
  }),
  pairedTheme({
    id: "rose",
    name: "蔷薇邮局",
    nameEn: "Rose Post",
    accent: "#b17d8a",
    accent2: "#b08f80",
    emphasis: "#b48973",
    material: { chrome: "duotone" },
    neutral: {
      dark: { hue: 354, chroma: 0.018 },
      light: { hue: 10, chroma: 0.015 },
    },
    darkBase: 0.184,
    paper: ["#f0e7e7", "#fbf6f5", "#fefcfc"],
    dark: { primaryText: "#dcbbca" },
    light: { primaryText: "#714152" },
  }),
  pairedTheme({
    id: "violet",
    name: "紫藤书屋",
    nameEn: "Wisteria",
    accent: "#8a7ca4",
    accent2: "#9298a3",
    emphasis: "#a787a3",
    material: { chrome: "duotone" },
    neutral: {
      dark: { hue: 301, chroma: 0.016 },
      light: { hue: 292, chroma: 0.015 },
    },
    darkBase: 0.198,
    paper: ["#ebe8f0", "#f8f7fb", "#fdfcfd"],
    dark: { primaryText: "#cbc0dc" },
    light: { primaryText: "#57476a" },
  }),
  pairedTheme({
    id: "mist-isle",
    name: "远洋电台",
    nameEn: "Coast Radio",
    accent: "#5f7198",
    accent2: "#799e96",
    emphasis: "#78a79f",
    material: { chrome: "accent" },
    neutral: {
      dark: { hue: 264, chroma: 0.022 },
      light: { hue: 257, chroma: 0.019 },
    },
    darkBase: 0.150,
    paper: ["#e3e9f2", "#f5f7fc", "#fbfcfe"],
    dark: { primaryText: "#b7c6e3" },
    light: { primaryText: "#384e75" },
  }),
  pairedTheme({
    id: "monochrome",
    name: "银盐暗房",
    nameEn: "Darkroom",
    accent: "#767676",
    accent2: "#a3a3a3",
    emphasis: "#898989",
    material: { chrome: "neutral" },
    neutral: { chroma: 0 },
    ramp: "normal",
    darkBase: 0.137,
    paper: ["#e6e6e6", "#f8f8f8", "#ffffff"],
    dark: {
      primaryText: "#f1f1f1",
      primaryMuted: rgbaFromHex("#ffffff", 0.09),
      primaryBorder: rgbaFromHex("#ffffff", 0.2),
    },
    light: {
      primaryText: "#202020",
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
