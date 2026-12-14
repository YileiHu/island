export type SettingsCategory =
  | "general"
  | "vaults"
  | "editor"
  | "canvas"
  | "appearance"
  | "search"
  | "external"
  | "shortcuts";

export const SETTINGS_CATEGORIES: readonly SettingsCategory[] = [
  "general",
  "vaults",
  "editor",
  "canvas",
  "appearance",
  "search",
  "external",
  "shortcuts",
];

export interface SettingsTarget { category: SettingsCategory; anchor?: string }

export function isSettingsCategory(value: unknown): value is SettingsCategory {
  return typeof value === "string" && (SETTINGS_CATEGORIES as readonly string[]).includes(value);
}

export const SETTINGS_LABELS = {
  general: "settings.catGeneral", appearance: "settings.catAppearance",
  vaults: "settings.catLibrary", editor: "settings.catEditor",
  canvas: "settings.catCanvas", search: "settings.catSearch",
  shortcuts: "settings.catShortcuts", external: "settings.catExternal",
} as const satisfies Record<SettingsCategory, string>;
