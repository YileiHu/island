// Theme decoration layer: patterns and surface effects are described as data
// and rendered into CSS variables here, so a "fancy" theme never ships custom
// CSS and components never branch on the theme id.
//
// Every token is a no-op by default (`none` / `0px` / the normal sheen), and
// patterns are pure generators: a new look is a new kind (one function + one
// line in the docs), not a new stylesheet.

import { taper } from "./themeEngravings";
import { isHexColor, rgbaFromHex } from "./themeColor";
import type { DecorationLevel } from "./models";
import type { ColorModeName } from "./themes";

export type PatternKind = "grid" | "pixels" | "scanlines" | "waves" | "contours" | "matrix";

export interface PatternSpec {
  kind: PatternKind;
  /** Base spacing in px. Kind-specific defaults; clamped to a sane band. */
  scale?: number;
  /** Stroke/ink opacity, 0..0.4 (higher would fight the page text). */
  opacity?: number;
  /** Ink hex; defaults to the theme accent. */
  color?: string;
  /** Stroke thickness in px (line kinds). */
  weight?: number;
}

/** Soft ambient wash behind the texture — the "bright accent fading into
 *  charcoal" layer. Two shapes: a radial light source or a linear wash. */
export interface BloomSpec {
  /** Default "radial". */
  kind?: "radial" | "linear";
  /** Hex; defaults to the theme accent. */
  color?: string;
  /** Peak alpha, 0..0.85. Default 0.3. */
  opacity?: number;
  /** Radial center as percentages of the window; may sit outside 0..100. */
  x?: number;
  y?: number;
  /** Radial ellipse radius in percent of the window size. Default 130. */
  size?: number;
  /** Radial vertical radius as a fraction of `size`. Default 1. */
  aspect?: number;
  /** Linear gradient direction in degrees (180 = top→bottom). Default 180. */
  angle?: number;
  /** Where the color reaches zero, as a fraction of the gradient length. Default 0.7. */
  fade?: number;
}

/** Square-matrix texture for hovered controls. */
export interface HighlightSpec {
  /** Hex; defaults to the theme accent. */
  color?: string;
  /** 0..1 field opacity. Default 0.6. */
  opacity?: number;
  /** Grid pitch in px. Default 4. */
  scale?: number;
  /** Square size in px. Default 2. */
  weight?: number;
}

export interface ThemeFx {
  /** Ambient pattern behind the page canvas. */
  pattern?: PatternSpec | { kind: keyof typeof photoPatterns };
  /** One or more washes under the pattern (gradient instead of a flat block). */
  bloom?: BloomSpec | BloomSpec[];
  /** Optional square-matrix tint + border for hovered buttons. */
  hover?: HighlightSpec;
  /** Optional matrix used by an already-selected control on hover (e.g. the
   *  active tab); defaults to the theme accent. */
  selectedHover?: HighlightSpec;
  /** Optional focus decoration for fields: a thin border + matrix wash. */
  focus?: { color?: string; textureOpacity?: number };
}

export interface ThemeMaterial {
  /** Tint only the existing low-opacity chrome washes. */
  chrome?: "accent" | "neutral" | "duotone";
  /** Backdrop blur in px for floating panels. */
  blur?: number;
}

export interface PatternLayer {
  images: string[];
  sizes: string[];
  repeats: string[];
}

/** Variables owned by the decoration layer; cleared before each theme applies. */
export const FX_VAR_KEYS = [
  "--fx-image",
  "--fx-size",
  "--fx-repeat",
  "--fx-hover-image",
  "--fx-hover-size",
  "--fx-hover-opacity",
  "--fx-hover-border",
  "--fx-selected-hover-image",
  "--fx-selected-hover-size",
  "--fx-selected-hover-opacity",
  "--fx-selected-hover-border",
  "--focus-border-color",
  "--focus-texture-opacity",
] as const;

const SCALE_BOUNDS: Record<PatternKind, { min: number; max: number; fallback: number }> = {
  grid: { min: 2, max: 64, fallback: 8 },
  pixels: { min: 2, max: 32, fallback: 4 },
  scanlines: { min: 2, max: 32, fallback: 4 },
  waves: { min: 24, max: 320, fallback: 96 },
  contours: { min: 120, max: 800, fallback: 320 },
  matrix: { min: 2, max: 10, fallback: 4 },
};

const DEFAULT_OPACITY: Record<PatternKind, number> = {
  grid: 0.1,
  pixels: 0.12,
  scanlines: 0.12,
  waves: 0.14,
  contours: 0.1,
  matrix: 0.05,
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const finiteOr = (value: number | undefined, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** ASCII-only base64 (the SVG is generated from numbers and hex colors), so the
 *  same module works in the renderer and in Node without Buffer/btoa. */
function base64(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 3) {
    const a = input.charCodeAt(i);
    const b = input.charCodeAt(i + 1);
    const c = input.charCodeAt(i + 2);
    out += BASE64[a >> 2];
    out += BASE64[((a & 3) << 4) | (Number.isNaN(b) ? 0 : b >> 4)];
    out += Number.isNaN(b) ? "=" : BASE64[((b & 15) << 2) | (Number.isNaN(c) ? 0 : c >> 6)];
    out += Number.isNaN(c) ? "=" : BASE64[c & 63];
  }
  return out;
}

function svgUrl(svg: string): string {
  return `url("data:image/svg+xml;base64,${base64(svg)}")`;
}

const round = (value: number): number => Math.round(value * 10) / 10;

/** Deterministic sine wave tile: 48 segments per period so the seam matches. */
function wavesTile(ink: string, period: number, weight: number): PatternLayer {
  const amplitude = Math.max(2, Math.round(period / 8));
  const height = amplitude * 2 + weight * 2;
  const mid = amplitude + weight;
  const path = (phase: number): string => {
    const points: string[] = [];
    for (let i = 0; i <= 48; i += 1) {
      const x = (period * i) / 48;
      const y = mid + Math.sin((2 * Math.PI * i) / 48 + phase) * amplitude * 0.8;
      points.push(`${i === 0 ? "M" : "L"}${round(x)},${round(y)}`);
    }
    return points.join(" ");
  };
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${period}" height="${height}" ` +
    `viewBox="0 0 ${period} ${height}">` +
    `<path d="${path(0)}" fill="none" stroke="${ink}" stroke-width="${weight}" stroke-linejoin="round"/>` +
    `</svg>`;
  return {
    images: [svgUrl(svg)],
    sizes: [`${period}px ${height}px`],
    repeats: ["repeat"],
  };
}

/** Closed loop through the points using midpoint quadratics (no visible facets). */
function smoothClosedPath(points: Array<[number, number]>): string {
  const mid = (a: [number, number], b: [number, number]): [number, number] => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
  ];
  const count = points.length;
  const start = mid(points[count - 1], points[0]);
  let d = `M${Math.round(start[0])} ${Math.round(start[1])}`;
  for (let i = 0; i < count; i += 1) {
    const next = points[(i + 1) % count];
    const end = mid(points[i], next);
    d += `Q${Math.round(points[i][0])} ${Math.round(points[i][1])} ${Math.round(end[0])} ${Math.round(end[1])}`;
  }
  return `${d}Z`;
}

/** Match the viewport without repeating or distorting the drawing. */
function drawingLayer(ink: string, weight: number, paths: string): PatternLayer {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" ` +
    `viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" fill="none" ` +
    `stroke="${ink}" stroke-width="${weight}" stroke-linejoin="round">${paths}</svg>`;
  return { images: [svgUrl(svg)], sizes: ["cover"], repeats: ["no-repeat"] };
}

/** Topographic rings: three irregular centers, scaled to cover the viewport. */
function contoursTile(ink: string, scale: number, weight: number): PatternLayer {
  const levels = 10;
  const pointsPerLoop = 48;
  const centers = [
    { cx: 148, cy: 176, base: scale * 0.15, drift: 1.1 },
    { cx: 1040, cy: 252, base: scale * 0.18, drift: 2.4 },
    { cx: 520, cy: 772, base: scale * 0.14, drift: 3.7 },
  ];
  const paths: string[] = [];
  for (const { cx, cy, base, drift } of centers) {
    for (let level = 1; level <= levels; level += 1) {
      const radius = base * (0.65 + level * 0.43);
      // Keep the coastline in phase so neighbouring contours stay nested.
      const phase = drift + level * 0.055;
      const points: Array<[number, number]> = [];
      for (let i = 0; i < pointsPerLoop; i += 1) {
        const theta = (2 * Math.PI * i) / pointsPerLoop;
        const wobble =
          1 +
          0.14 * Math.sin(3 * theta + phase) +
          0.075 * Math.sin(5 * theta - phase) +
          0.035 * Math.cos(8 * theta + drift);
        const r = radius * wobble;
        points.push([
          cx + Math.cos(theta) * r,
          cy + (0.74 * Math.sin(theta) - 0.2 * Math.cos(theta)) * r,
        ]);
      }
      // Taper only the outer strokes so the last loop doesn't frame the page.
      const strength = taper(level / levels);
      paths.push(
        `<path d="${smoothClosedPath(points)}" ` +
          `stroke-opacity="${strength.toFixed(3)}" ` +
          `vector-effect="non-scaling-stroke"/>`,
      );
    }
  }
  return drawingLayer(ink, weight, paths.join(""));
}

/** Fine pixel matrix: a dense micro-square array with sparse lit cells.
 *  The array comes from a cheap CSS checker; only the lit cells are drawn in an
 *  SVG tile, so the data URI stays around 1 KB. Lit cells are deterministic
 *  (seeded), never Math.random, so the texture is stable across launches. */
function matrixTile(ink: string, pitch: number, baseAlpha: number): PatternLayer {
  const cells = 24;
  const tile = cells * pitch;
  const cell = Math.max(1, pitch - 2);
  let seed = 0x9e3779b9;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  const used = new Set<number>();
  const count = Math.round(cells * cells * 0.04);
  const rects: string[] = [];
  while (used.size < count) {
    const index = Math.floor(rand() * cells * cells);
    if (used.has(index)) continue;
    used.add(index);
    const cx = index % cells;
    const cy = Math.floor(index / cells);
    const inkAlpha = Math.round((0.2 + rand() * 0.35) * 100) / 100;
    rects.push(
      `<rect x="${cx * pitch + 1}" y="${cy * pitch + 1}" width="${cell}" height="${cell}" ` +
        `fill="${rgbaFromHex(ink, inkAlpha)}"/>`,
    );
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tile}" height="${tile}" ` +
    `viewBox="0 0 ${tile} ${tile}">${rects.join("")}</svg>`;
  const checker =
    `repeating-conic-gradient(rgba(255, 255, 255, ${baseAlpha}) 0% 25%, transparent 0% 50%)`;
  return {
    images: [svgUrl(svg), checker],
    sizes: [`${tile}px ${tile}px`, `${pitch}px ${pitch}px`],
    repeats: ["repeat", "repeat"],
  };
}

/** One soft wash: bright at the source, gone before the far edge. */
function bloomLayer(spec: BloomSpec, accent: string): string {
  const color = spec.color ?? accent;
  const opacity = Math.round(clamp(finiteOr(spec.opacity, 0.3), 0, 0.85) * 1000) / 1000;
  const fade = clamp(finiteOr(spec.fade, 0.7), 0.15, 0.95);
  // Sample a smoothstep falloff. A linear tail meeting a flat background
  // makes the outline of a large ellipse visible even at low opacity.
  const stops = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const alpha = opacity * (1 - t) ** 2 * (1 + 2 * t);
    return `${rgbaFromHex(color, Number(alpha.toFixed(5)))} ${round(t * fade * 100)}%`;
  }).join(", ");
  if (spec.kind === "linear") {
    const angle = clamp(finiteOr(spec.angle, 180), 0, 360);
    return `linear-gradient(${angle}deg, ${stops})`;
  }
  const x = clamp(finiteOr(spec.x, 15), -50, 150);
  const y = clamp(finiteOr(spec.y, -20), -50, 150);
  const size = clamp(finiteOr(spec.size, 130), 20, 240);
  const aspect = clamp(finiteOr(spec.aspect, 1), 0.2, 2);
  return `radial-gradient(${size}% ${Math.round(size * aspect)}% at ${x}% ${y}%, ${stops})`;
}

/** One square per tile for the shared hover and selected-hover textures. */
function highlightTile(spec: HighlightSpec, accent: string): { image: string; size: string } {
  const pitch = clamp(finiteOr(spec.scale, 4), 2, 12);
  const square = clamp(finiteOr(spec.weight, 2), 1, pitch);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${pitch}" height="${pitch}" ` +
    `viewBox="0 0 ${pitch} ${pitch}">` +
    `<rect x="0" y="0" width="${square}" height="${square}" fill="${spec.color ?? accent}"/>` +
    `</svg>`;
  return { image: svgUrl(svg), size: `${pitch}px ${pitch}px` };
}

interface RasterArtwork {
  image: URL;
  width: string;
  ratio: number;
  opacity: number;
  fadeEnd: string;
  fadeX?: readonly [start: string, end: string];
}

// Bottom-right artwork fades into the page with a base-colour veil.
const photoPatterns = {
  pulse: (mode: ColorModeName) => ({
    image: mode === "dark"
      ? new URL("../assets/themes/pulse-dark.webp", import.meta.url)
      : new URL("../assets/themes/pulse-light.webp", import.meta.url),
    width: "min(60vw, 108vh)",
    ratio: 1024 / 1536,
    opacity: mode === "dark" ? 0.62 : 0.52,
    fadeEnd: "68%",
  }),
  dunes: (mode: ColorModeName) => ({
    image: mode === "dark"
      ? new URL("../assets/themes/dunes-dark.webp", import.meta.url)
      : new URL("../assets/themes/dunes-light.webp", import.meta.url),
    width: "min(60vw, 108vh)",
    ratio: 1024 / 1536,
    opacity: mode === "dark" ? 0.56 : 0.43,
    fadeEnd: "68%",
  }),
  galaxy: (mode: ColorModeName) => ({
    image: mode === "dark"
      ? new URL("../assets/themes/galaxy-dark.webp", import.meta.url)
      : new URL("../assets/themes/galaxy-light.webp", import.meta.url),
    width: "min(56vw, 100vh)",
    ratio: 1024 / 1536,
    opacity: mode === "dark" ? 0.6 : 0.62,
    fadeEnd: "62%",
    // Keep the Milky Way and planet visible while the star field fades into the text area.
    fadeX: ["8%", "68%"] as const,
  }),
  rose: (mode: ColorModeName) => ({
    image: mode === "dark"
      ? new URL("../assets/themes/rose-dark.webp", import.meta.url)
      : new URL("../assets/themes/rose-light.webp", import.meta.url),
    width: "min(60vw, 108vh)",
    ratio: 1024 / 1536,
    opacity: mode === "dark" ? 0.6 : 0.46,
    fadeEnd: "68%",
  }),
  amethyst: (mode: ColorModeName) => ({
    image: mode === "dark"
      ? new URL("../assets/themes/amethyst-dark.webp", import.meta.url)
      : new URL("../assets/themes/amethyst-light.webp", import.meta.url),
    width: "min(60vw, 108vh)",
    ratio: 1024 / 1536,
    opacity: mode === "dark" ? 0.65 : 0.48,
    fadeEnd: "78%",
  }),
  graphite: (mode: ColorModeName) => ({
    image: mode === "dark"
      ? new URL("../assets/themes/graphite-dark.webp", import.meta.url)
      : new URL("../assets/themes/graphite-light.webp", import.meta.url),
    width: "min(60vw, 108vh)",
    ratio: 1024 / 1536,
    opacity: mode === "dark" ? 0.59 : 0.64,
    fadeEnd: "68%",
  }),
  foliage: (mode: ColorModeName) => ({
    image: mode === "dark"
      ? new URL("../assets/themes/foliage-dark.webp", import.meta.url)
      : new URL("../assets/themes/foliage-light.webp", import.meta.url),
    width: "min(60vw, 108vh)",
    ratio: 1024 / 1536,
    opacity: mode === "dark" ? 0.59 : 0.65,
    fadeEnd: "48%",
  }),
  silk: (mode: ColorModeName) => ({
    image: mode === "dark"
      ? new URL("../assets/themes/silk-dark.webp", import.meta.url)
      : new URL("../assets/themes/silk-light.webp", import.meta.url),
    width: "min(60vw, 108vh)",
    ratio: 1024 / 1536,
    opacity: mode === "dark" ? 0.6 : 0.49,
    fadeEnd: "68%",
  }),
};

function isPhoto(spec: NonNullable<ThemeFx["pattern"]>): spec is { kind: keyof typeof photoPatterns } {
  return Object.prototype.hasOwnProperty.call(photoPatterns, spec.kind);
}

export function patternLayer(spec: ThemeFx["pattern"], accent: string, mode: ColorModeName): PatternLayer | null {
  if (!spec) return null;
  if (isPhoto(spec)) {
    const artwork: RasterArtwork = photoPatterns[spec.kind](mode);
    const { image, width, ratio, opacity, fadeEnd } = artwork;
    const [startX, endX] = artwork.fadeX ?? ["1%", "54%"];
    const size = `${width} calc(${width} * ${ratio})`;
    const base = "rgb(var(--c-base))";
    const veil = `rgb(var(--c-base) / ${opacity})`;
    return {
      images: [
        `linear-gradient(to right, ${base} ${startX}, transparent ${endX})`,
        `linear-gradient(to bottom, ${base} 2%, ${veil} ${fadeEnd})`,
        `url("${image.href}")`,
      ],
      sizes: [size, size, `${width} auto`],
      repeats: ["no-repeat", "no-repeat", "no-repeat"],
    };
  }
  const bounds = SCALE_BOUNDS[spec.kind];
  if (!bounds) return null;
  const scale = clamp(finiteOr(spec.scale, bounds.fallback), bounds.min, bounds.max);
  const opacity = clamp(finiteOr(spec.opacity, DEFAULT_OPACITY[spec.kind]), 0, 0.4);
  const weight = clamp(finiteOr(spec.weight, 1), 0.5, 3);
  const ink = rgbaFromHex(spec.color ?? accent, opacity);

  switch (spec.kind) {
    case "grid": {
      const step = Math.round(scale);
      const line = `${weight}px`;
      return {
        images: [
          `repeating-linear-gradient(to right, ${ink} 0 ${line}, transparent ${line} ${step}px)`,
          `repeating-linear-gradient(to bottom, ${ink} 0 ${line}, transparent ${line} ${step}px)`,
        ],
        sizes: [`${step}px ${step}px`, `${step}px ${step}px`],
        repeats: ["repeat", "repeat"],
      };
    }
    case "pixels": {
      const step = Math.round(scale);
      return {
        images: [`repeating-conic-gradient(${ink} 0% 25%, transparent 0% 50%)`],
        sizes: [`${step}px ${step}px`],
        repeats: ["repeat"],
      };
    }
    case "scanlines": {
      const step = Math.round(scale);
      return {
        images: [
          `repeating-linear-gradient(to bottom, ${ink} 0 ${weight}px, transparent ${weight}px ${step}px)`,
        ],
        sizes: [`${step}px ${step}px`],
        repeats: ["repeat"],
      };
    }
    case "waves":
      return wavesTile(ink, Math.round(scale), weight);
    case "contours":
      return contoursTile(ink, Math.round(scale), weight);
    case "matrix":
      return matrixTile(spec.color ?? accent, Math.round(scale), opacity);
    default:
      return null;
  }
}

/** Clamp one authored wash. Throws on a typo so a bad theme fails loudly. */
function normalizeBloom(spec: BloomSpec): BloomSpec {
  if (spec.color && !isHexColor(spec.color)) {
    throw new Error(`theme fx: invalid bloom color ${spec.color}`);
  }
  if (spec.kind && spec.kind !== "radial" && spec.kind !== "linear") {
    throw new Error(`theme fx: unknown bloom kind ${String(spec.kind)}`);
  }
  return {
    kind: spec.kind ?? "radial",
    color: spec.color,
    opacity: clamp(finiteOr(spec.opacity, 0.3), 0, 0.85),
    x: clamp(finiteOr(spec.x, 15), -50, 150),
    y: clamp(finiteOr(spec.y, -20), -50, 150),
    size: clamp(finiteOr(spec.size, 130), 20, 240),
    aspect: clamp(finiteOr(spec.aspect, 1), 0.2, 2),
    angle: clamp(finiteOr(spec.angle, 180), 0, 360),
    fade: clamp(finiteOr(spec.fade, 0.7), 0.15, 0.95),
  };
}

export function normalizeThemeFx(fx: ThemeFx | undefined): ThemeFx | undefined {
  if (!fx) return undefined;
  const next: ThemeFx = {};
  if (fx.pattern && isPhoto(fx.pattern)) {
    next.pattern = { kind: fx.pattern.kind };
  } else if (fx.pattern) {
    const { kind } = fx.pattern;
    if (!(kind in SCALE_BOUNDS)) throw new Error(`theme fx: unknown pattern kind ${String(kind)}`);
    if (fx.pattern.color && !isHexColor(fx.pattern.color)) {
      throw new Error(`theme fx: invalid pattern color ${fx.pattern.color}`);
    }
    const bounds = SCALE_BOUNDS[kind];
    next.pattern = {
      kind,
      scale: clamp(finiteOr(fx.pattern.scale, bounds.fallback), bounds.min, bounds.max),
      opacity: clamp(finiteOr(fx.pattern.opacity, DEFAULT_OPACITY[kind]), 0, 0.4),
      color: fx.pattern.color,
      weight: clamp(finiteOr(fx.pattern.weight, 1), 0.5, 3),
    };
  }
  if (fx.bloom) {
    const specs = Array.isArray(fx.bloom) ? fx.bloom : [fx.bloom];
    const normalized = specs.map((spec) => normalizeBloom(spec));
    next.bloom = Array.isArray(fx.bloom) ? normalized : normalized[0];
  }
  if (fx.focus) {
    if (fx.focus.color && !isHexColor(fx.focus.color)) {
      throw new Error(`theme fx: invalid focus color ${fx.focus.color}`);
    }
    next.focus = {
      color: fx.focus.color,
      textureOpacity: clamp(finiteOr(fx.focus.textureOpacity, 0.08), 0, 0.2),
    };
  }
  if (fx.selectedHover) {
    if (fx.selectedHover.color && !isHexColor(fx.selectedHover.color)) {
      throw new Error(`theme fx: invalid selectedHover color ${fx.selectedHover.color}`);
    }
    const pitch = clamp(finiteOr(fx.selectedHover.scale, 4), 2, 12);
    next.selectedHover = {
      color: fx.selectedHover.color,
      opacity: clamp(finiteOr(fx.selectedHover.opacity, 0.35), 0, 1),
      scale: pitch,
      weight: clamp(finiteOr(fx.selectedHover.weight, 2), 1, pitch),
    };
  }
  if (fx.hover) {
    if (fx.hover.color && !isHexColor(fx.hover.color)) {
      throw new Error(`theme fx: invalid hover color ${fx.hover.color}`);
    }
    const pitch = clamp(finiteOr(fx.hover.scale, 4), 2, 12);
    next.hover = {
      color: fx.hover.color,
      opacity: clamp(finiteOr(fx.hover.opacity, 0.55), 0, 1),
      scale: pitch,
      weight: clamp(finiteOr(fx.hover.weight, 2), 1, pitch),
    };
  }
  return next;
}

export function normalizeMaterial(material: ThemeMaterial = {}): ThemeMaterial {
  const { chrome = "accent", blur } = material;
  if (chrome !== "accent" && chrome !== "neutral" && chrome !== "duotone") {
    throw new Error(`theme material: unknown chrome tint ${String(chrome)}`);
  }
  return { chrome, blur: blur === undefined ? undefined : clamp(finiteOr(blur, 0), 0, 40) };
}

/** Variables to apply for a theme. Pattern keys are always present so switching
 *  back to a plain theme resets them; effect keys only appear when authored. */
export function renderThemeFx(
  fx: ThemeFx | undefined,
  accent: string,
  mode: ColorModeName,
  level: DecorationLevel,
): { vars: Record<string, string>; pattern: boolean; photo: boolean } {
  // Skip SVG generation and image URL resolution altogether when disabled.
  const background = level === "off" ? undefined : fx;
  const layer = patternLayer(background?.pattern, accent, mode);
  const bloom = background?.bloom;
  const bloomSpecs = bloom ? (Array.isArray(bloom) ? bloom : [bloom]) : [];
  const blooms = bloomSpecs.map((spec) => bloomLayer(spec, accent));
  // Every layer needs its own size/repeat entry: CSS repeats a shorter list from
  // the start, which would give the last wash a tile size instead of "auto".
  const images = [...(layer?.images ?? []), ...blooms];
  const sizes = [...(layer?.sizes ?? []), ...blooms.map(() => "auto")];
  const repeats = [...(layer?.repeats ?? []), ...blooms.map(() => "no-repeat")];
  if (level === "soft" && images.length) {
    // A single veil covers photos, vector art and blooms without fading controls.
    const veil = "rgb(var(--c-base) / 0.55)";
    images.unshift(`linear-gradient(${veil}, ${veil})`);
    sizes.unshift("100% 100%");
    repeats.unshift("no-repeat");
  }
  const hover = fx?.hover ? highlightTile(fx.hover, accent) : null;
  const selectedHover = fx?.selectedHover ? highlightTile(fx.selectedHover, accent) : null;
  const vars: Record<string, string> = {
    "--fx-image": images.join(", ") || "none",
    "--fx-size": sizes.join(", ") || "auto",
    "--fx-repeat": repeats.join(", ") || "repeat",
    "--fx-hover-image": hover?.image ?? "none",
    "--fx-hover-size": hover?.size ?? "4px 4px",
    "--fx-hover-opacity": fx?.hover
      ? String(clamp(finiteOr(fx.hover.opacity, 0.55), 0, 1))
      : "0",
    "--fx-hover-border": fx?.hover?.color ?? "transparent",
    "--fx-selected-hover-image": selectedHover?.image ?? "none",
    "--fx-selected-hover-size": selectedHover?.size ?? "4px 4px",
    "--fx-selected-hover-opacity": fx?.selectedHover
      ? String(clamp(finiteOr(fx.selectedHover.opacity, 0.35), 0, 1))
      : "0",
    "--fx-selected-hover-border": fx?.selectedHover?.color ?? "transparent",
    "--focus-border-color": fx?.focus?.color ?? "transparent",
    "--focus-texture-opacity": fx?.focus
      ? String(clamp(finiteOr(fx.focus.textureOpacity, 0.08), 0, 0.2))
      : "0",
  };
  return {
    vars,
    pattern: Boolean(images.length),
    photo: Boolean(background?.pattern && isPhoto(background.pattern)),
  };
}
