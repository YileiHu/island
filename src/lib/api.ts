import type { DesktopAPI } from "../../electron/preload";
import { PDF_SCAN_SUPERSEDED } from "../shared/models";

/** Electron preserves the error message, not custom error properties, across invoke. */
export function isPdfScanSuperseded(error: unknown): boolean {
  return String(error).includes(PDF_SCAN_SUPERSEDED);
}

declare global {
  interface Window {
    desktop: DesktopAPI;
  }
}
