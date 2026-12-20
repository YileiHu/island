import type { DesktopAPI } from "../../electron/preload";
import { PDF_SCAN_SUPERSEDED } from "../shared/models";

/** Electron preserves the error message, not custom error properties, across invoke. */
export function isPdfScanSuperseded(error: unknown): boolean {
  return String(error).includes(PDF_SCAN_SUPERSEDED);
}

// Resolved once before mounting the workspace, like the main process profile.
export let managedDiaryRoot = "";
export let whiteboardsRoot: string;
export async function loadLibraryRoots() {
  whiteboardsRoot = await window.desktop.getWhiteboardsRoot();
  managedDiaryRoot = await window.desktop.getSetting("growth_diary_vault") ?? "";
  const lang = await window.desktop.getSetting("ui_lang");
  if (lang === "zh" || lang === "en") localStorage.setItem("ui_lang", lang);
  else await window.desktop.setSetting("ui_lang", localStorage.getItem("ui_lang") === "en" ? "en" : "zh");
}

declare global {
  interface Window {
    desktop: DesktopAPI;
  }
}
