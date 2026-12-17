import type { DesktopAPI } from "../../electron/preload";
import { PDF_SCAN_SUPERSEDED } from "../shared/models";

/** Electron preserves the error message, not custom error properties, across invoke. */
export function isPdfScanSuperseded(error: unknown): boolean {
  return String(error).includes(PDF_SCAN_SUPERSEDED);
}

// Resolved once before mounting the workspace, like the main process profile.
export let whiteboardsRoot: string;
export async function loadLibraryRoots() {
  whiteboardsRoot = await window.desktop.getWhiteboardsRoot();
}

declare global {
  interface Window {
    desktop: DesktopAPI;
  }
}
