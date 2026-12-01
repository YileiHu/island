/**
 * Shared Settings category navigation. Settings stays mounted like every other
 * module, so writing localStorage is not enough to jump to a category from the
 * growth module; callers dispatch this event instead.
 */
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

export const SETTINGS_OPEN_EVENT = "prism:open-settings";

export function isSettingsCategory(value: unknown): value is SettingsCategory {
  return typeof value === "string" && (SETTINGS_CATEGORIES as readonly string[]).includes(value);
}

export function openSettingsCategory(category: SettingsCategory, anchor?: string): void {
  window.dispatchEvent(new CustomEvent(SETTINGS_OPEN_EVENT, { detail: { category, anchor } }));
}
