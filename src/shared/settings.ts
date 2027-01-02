// Typed preference registry shared by the renderer and the Electron main
// process. The settings table stores raw strings; this module owns defaults,
// validation and string codecs so both sides agree on the shape.

import type { DecorationLevel } from "./models";
import { DEFAULT_SHORTCUTS, normalizeShortcuts, type ShortcutMap } from "./shortcuts";
import { DEFAULT_THEME_ID, THEME_IDS } from "./themes";
import {
  normalizeEdgeStyle,
  type CanvasEdgeStyle,
  DEFAULT_FONT_SIZE,
  MAX_FONT_SIZE,
  MAX_NODE_HEIGHT,
  MAX_NODE_WIDTH,
  MIN_FONT_SIZE,
  MIN_NODE_HEIGHT,
  MIN_NODE_WIDTH,
  NODE_HEIGHT,
  NODE_WIDTH,
  TEXT_ALIGNS,
  TEXT_VALIGNS,
  type CanvasTextAlign,
  type CanvasVerticalAlign,
} from "../lib/canvas/model";

export type ColorMode = "dark" | "light" | "system";

export type CanvasBackground = "dots" | "lines" | "cross" | "none";

// What the title-bar close button (and Alt+F4) does. "tray" hides the window
// and keeps the app running so the show-main shortcut stays available.
export type CloseBehavior = "quit" | "tray";

// Card style presets dragged from the canvas slot bar. Only style and size are
// kept — text, notes and targets belong to the card instance.
export interface CanvasPreset {
  id: string;
  name: string;
  color: string;
  fontSize: number;
  bold: boolean;
  align: CanvasTextAlign;
  valign: CanvasVerticalAlign;
  width: number;
  height: number;
}

export const MAX_CANVAS_PRESETS = 8;

export const MEDIA_RATES = ["0.5", "0.75", "1", "1.25", "1.5", "1.75", "2"] as const;
export const TASK_HORIZONS = ["3", "7", "14", "30"] as const;

export interface AppSettings {
  motion: "system" | "on" | "off";
  background_decoration: DecorationLevel;
  transparency_effects: boolean;
  color_mode: ColorMode;
  // Selected theme id. Registered here so the main
  // process can paint the native window in the theme's base color before the
  // renderer mounts.
  theme: string;
  restore_note_tabs: boolean;
  close_behavior: CloseBehavior;
  auto_launch: boolean;
  // Only meaningful with auto_launch: start with no main window, tray only.
  auto_launch_hidden: boolean;
  private_lock_minutes: number;
  diary_cover_title: string;
  default_notes_dir: string;
  image_path_style: "note" | "vault" | "name";
  note_insert_title: boolean;
  slash_insert: boolean;
  read_task_toggle: boolean;
  autosave_delay: number;
  default_view: "read" | "edit";
  indent_width: number;
  line_wrapping: boolean;
  content_font_size: number;
  content_line_height: number;
  content_width: number;
  show_frontmatter: boolean;
  note_default_sort: "title" | "modified" | "added";
  canvas_default_sort: "title" | "modified" | "added";
  search_group_preview: number;
  search_show_recent: boolean;
  search_result_limit: number;
  week_start: "language" | "monday" | "sunday";
  task_default_date: "today" | "tomorrow" | "undated";
  task_soon_days: typeof TASK_HORIZONS[number];
  browser_path: string;
  mobile_sync_enabled: boolean;
  mobile_sync_address: string;
  mobile_sync_same_subnet: boolean;
  mobile_sync_artwork: "all" | "cover" | "none";
  pdf_default_sort: "title" | "added" | "modified" | "pages";
  pdf_default_zoom: number;
  pdf_default_spread: boolean;
  media_default_rate: typeof MEDIA_RATES[number];
  media_playback: "stop" | "sequence" | "repeatOne";
  double_shift_search: boolean;
  shortcuts: ShortcutMap;
  canvas_edge_style: CanvasEdgeStyle;
  canvas_presets: CanvasPreset[];
  canvas_show_minimap: boolean;
  canvas_background: CanvasBackground;
  canvas_grid_size: number;
  canvas_snap_to_grid: boolean;
  // Note body / heading / bold colors, configured independently per color mode
  /** Pin the fixed colours below; off (default) follows the active theme. */
  md_colors_fixed: boolean;
  md_body_dark: string;
  md_h1_dark: string;
  md_h2_dark: string;
  md_h3_dark: string;
  md_h4_dark: string;
  md_h5_dark: string;
  md_h6_dark: string;
  md_bold_dark: string;
  md_body_light: string;
  md_h1_light: string;
  md_h2_light: string;
  md_h3_light: string;
  md_h4_light: string;
  md_h5_light: string;
  md_h6_light: string;
  md_bold_light: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  motion: "system",
  background_decoration: "standard",
  transparency_effects: true,
  color_mode: "dark",
  theme: DEFAULT_THEME_ID,
  restore_note_tabs: true,
  close_behavior: "quit",
  auto_launch: false,
  auto_launch_hidden: true,
  private_lock_minutes: 10,
  diary_cover_title: "",
  default_notes_dir: "",
  image_path_style: "note",
  note_insert_title: true,
  slash_insert: true,
  read_task_toggle: true,
  autosave_delay: 1000,
  default_view: "read",
  indent_width: 4,
  line_wrapping: true,
  content_font_size: 16,
  content_line_height: 1.7,
  content_width: 750,
  show_frontmatter: true,
  note_default_sort: "title",
  canvas_default_sort: "modified",
  search_group_preview: 4,
  search_show_recent: true,
  search_result_limit: 200,
  week_start: "language",
  task_default_date: "today",
  task_soon_days: "7",
  browser_path: "",
  mobile_sync_enabled: false,
  mobile_sync_address: "",
  mobile_sync_same_subnet: false,
  mobile_sync_artwork: "all",
  pdf_default_sort: "title",
  pdf_default_zoom: 50,
  pdf_default_spread: false,
  media_default_rate: "1",
  media_playback: "sequence",
  double_shift_search: true,
  shortcuts: { ...DEFAULT_SHORTCUTS },
  canvas_edge_style: normalizeEdgeStyle({}),
  canvas_presets: [],
  canvas_show_minimap: true,
  canvas_background: "dots",
  canvas_grid_size: 22,
  canvas_snap_to_grid: false,
  md_colors_fixed: false,
  md_body_dark: "#e8e8eb",
  md_h1_dark: "#e58080",
  md_h2_dark: "#7fc87f",
  md_h3_dark: "#85b6ee",
  md_h4_dark: "#ab98f0",
  md_h5_dark: "#6fcdcd",
  md_h6_dark: "#eda05c",
  md_bold_dark: "#f6d968",
  md_body_light: "#1b1b1e",
  md_h1_light: "#9c453a",
  md_h2_light: "#3f6b45",
  md_h3_light: "#37699b",
  md_h4_light: "#6a54a0",
  md_h5_light: "#2f6f68",
  md_h6_light: "#9c5c2e",
  md_bold_light: "#8a4358",
};

export type SettingKey = keyof AppSettings;

export type NumberRange = { min: number; max: number; step: number };

export type SettingMeta =
  | { kind: "enum"; options: readonly string[] }
  | { kind: "number"; range: NumberRange }
  | { kind: "boolean" }
  | { kind: "string" }
  | { kind: "color" }
  | { kind: "json" };

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function isHexColor(value: string): boolean {
  return HEX_COLOR.test(value);
}

export const SETTING_META: Record<SettingKey, SettingMeta> = {
  motion: { kind: "enum", options: ["system", "on", "off"] },
  background_decoration: { kind: "enum", options: ["off", "soft", "standard"] },
  transparency_effects: { kind: "boolean" },
  color_mode: { kind: "enum", options: ["dark", "light", "system"] },
  theme: { kind: "enum", options: THEME_IDS },
  restore_note_tabs: { kind: "boolean" },
  close_behavior: { kind: "enum", options: ["quit", "tray"] },
  auto_launch: { kind: "boolean" },
  auto_launch_hidden: { kind: "boolean" },
  private_lock_minutes: { kind: "number", range: { min: 1, max: 120, step: 1 } },
  diary_cover_title: { kind: "string" },
  default_notes_dir: { kind: "string" },
  image_path_style: { kind: "enum", options: ["note", "vault", "name"] },
  note_insert_title: { kind: "boolean" },
  slash_insert: { kind: "boolean" },
  read_task_toggle: { kind: "boolean" },
  autosave_delay: { kind: "number", range: { min: 300, max: 3000, step: 100 } },
  default_view: { kind: "enum", options: ["read", "edit"] },
  indent_width: { kind: "number", range: { min: 2, max: 8, step: 2 } },
  line_wrapping: { kind: "boolean" },
  content_font_size: { kind: "number", range: { min: 12, max: 20, step: 0.5 } },
  content_line_height: { kind: "number", range: { min: 1.4, max: 2, step: 0.05 } },
  content_width: { kind: "number", range: { min: 560, max: 1000, step: 20 } },
  show_frontmatter: { kind: "boolean" },
  note_default_sort: { kind: "enum", options: ["title", "modified", "added"] },
  canvas_default_sort: { kind: "enum", options: ["title", "modified", "added"] },
  search_group_preview: { kind: "number", range: { min: 2, max: 10, step: 1 } },
  search_show_recent: { kind: "boolean" },
  search_result_limit: { kind: "number", range: { min: 50, max: 1000, step: 50 } },
  week_start: { kind: "enum", options: ["language", "monday", "sunday"] },
  task_default_date: { kind: "enum", options: ["today", "tomorrow", "undated"] },
  task_soon_days: { kind: "enum", options: TASK_HORIZONS },
  browser_path: { kind: "string" },
  mobile_sync_enabled: { kind: "boolean" },
  mobile_sync_address: { kind: "string" },
  mobile_sync_same_subnet: { kind: "boolean" },
  mobile_sync_artwork: { kind: "enum", options: ["all", "cover", "none"] },
  pdf_default_sort: { kind: "enum", options: ["title", "added", "modified", "pages"] },
  pdf_default_zoom: { kind: "number", range: { min: 10, max: 200, step: 10 } },
  pdf_default_spread: { kind: "boolean" },
  media_default_rate: { kind: "enum", options: MEDIA_RATES },
  media_playback: { kind: "enum", options: ["stop", "sequence", "repeatOne"] },
  double_shift_search: { kind: "boolean" },
  shortcuts: { kind: "json" },
  canvas_edge_style: { kind: "json" },
  canvas_presets: { kind: "json" },
  canvas_show_minimap: { kind: "boolean" },
  canvas_background: { kind: "enum", options: ["dots", "lines", "cross", "none"] },
  canvas_grid_size: { kind: "number", range: { min: 10, max: 60, step: 2 } },
  canvas_snap_to_grid: { kind: "boolean" },
  md_colors_fixed: { kind: "boolean" },
  md_body_dark: { kind: "color" },
  md_h1_dark: { kind: "color" },
  md_h2_dark: { kind: "color" },
  md_h3_dark: { kind: "color" },
  md_h4_dark: { kind: "color" },
  md_h5_dark: { kind: "color" },
  md_h6_dark: { kind: "color" },
  md_bold_dark: { kind: "color" },
  md_h1_light: { kind: "color" },
  md_h2_light: { kind: "color" },
  md_h3_light: { kind: "color" },
  md_h4_light: { kind: "color" },
  md_h5_light: { kind: "color" },
  md_h6_light: { kind: "color" },
  md_bold_light: { kind: "color" },
  md_body_light: { kind: "color" },
};

export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as SettingKey[];

function clampNumber(key: SettingKey, value: number): number {
  const meta = SETTING_META[key];
  if (meta.kind !== "number" || !Number.isFinite(value)) return DEFAULT_SETTINGS[key] as number;
  const { min, max } = meta.range;
  if (key === "search_group_preview") value = Math.round(value);
  return Math.min(max, Math.max(min, value));
}

function clampPresetNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function normalizeCanvasPresets(value: unknown): CanvasPreset[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const presets: CanvasPreset[] = [];
  for (const [index, item] of value.entries()) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    let id = typeof raw.id === "string" && raw.id ? raw.id : `p_${index}`;
    while (seen.has(id)) id = `${id}_`;
    seen.add(id);
    presets.push({
      id,
      name: typeof raw.name === "string" ? raw.name.trim().slice(0, 32) : "",
      color: typeof raw.color === "string" ? raw.color : "",
      fontSize: clampPresetNumber(raw.fontSize, DEFAULT_FONT_SIZE, MIN_FONT_SIZE, MAX_FONT_SIZE),
      bold: Boolean(raw.bold),
      align: TEXT_ALIGNS.includes(raw.align as CanvasTextAlign) ? raw.align as CanvasTextAlign : "left",
      valign: TEXT_VALIGNS.includes(raw.valign as CanvasVerticalAlign) ? raw.valign as CanvasVerticalAlign : "top",
      width: clampPresetNumber(raw.width, NODE_WIDTH, MIN_NODE_WIDTH, MAX_NODE_WIDTH),
      height: clampPresetNumber(raw.height, NODE_HEIGHT, MIN_NODE_HEIGHT, MAX_NODE_HEIGHT),
    });
    if (presets.length >= MAX_CANVAS_PRESETS) break;
  }
  return presets;
}

const JSON_NORMALIZERS: Partial<Record<SettingKey, (value: unknown) => unknown>> = {
  shortcuts: normalizeShortcuts,
  canvas_edge_style: normalizeEdgeStyle,
  canvas_presets: normalizeCanvasPresets,
};

// Parse a stored string into a valid value, falling back to the default.
export function decodeSetting<K extends SettingKey>(key: K, raw: string | null): AppSettings[K] {
  const fallback = DEFAULT_SETTINGS[key];
  if (raw === null) return fallback;
  const meta = SETTING_META[key];
  switch (meta.kind) {
    case "number": {
      const n = Number(raw);
      return (Number.isFinite(n) ? clampNumber(key, n) : fallback) as AppSettings[K];
    }
    case "boolean":
      return (raw === "true" || raw === "1" ? true : raw === "false" || raw === "0" ? false : fallback) as AppSettings[K];
    case "enum":
      return (meta.options.includes(raw) ? raw : fallback) as AppSettings[K];
    case "color":
      return (isHexColor(raw) ? raw : fallback) as AppSettings[K];
    case "json": {
      try {
        return (JSON_NORMALIZERS[key] ?? ((value: unknown) => value))(JSON.parse(raw)) as AppSettings[K];
      } catch {
        return fallback;
      }
    }
    default:
      return raw as AppSettings[K];
  }
}

// Coerce a value coming from the UI into a valid value for storage.
export function normalizeSetting<K extends SettingKey>(key: K, value: unknown): AppSettings[K] {
  const meta = SETTING_META[key];
  switch (meta.kind) {
    case "number":
      return clampNumber(key, typeof value === "number" ? value : Number(value)) as AppSettings[K];
    case "boolean":
      return Boolean(value) as AppSettings[K];
    case "enum":
      return (meta.options.includes(String(value)) ? String(value) : DEFAULT_SETTINGS[key]) as AppSettings[K];
    case "color": {
      const color = String(value ?? "");
      return (isHexColor(color) ? color : DEFAULT_SETTINGS[key]) as AppSettings[K];
    }
    case "json":
      return (JSON_NORMALIZERS[key] ?? ((input: unknown) => input))(value) as AppSettings[K];
    default:
      return String(value ?? "") as AppSettings[K];
  }
}

export function serializeSetting<K extends SettingKey>(key: K, value: AppSettings[K]): string {
  if (SETTING_META[key].kind === "json") return JSON.stringify(value);
  return String(value);
}
