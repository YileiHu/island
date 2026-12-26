import { documentAddress } from "../api";
import { notifyCanvasChanged } from "./events";

export async function renameCanvasFile(vaultPath: string, canvasPath: string, title: string) {
  const file = await window.desktop.renameCanvas(documentAddress(canvasPath), title);
  notifyCanvasChanged(vaultPath, { renamedFrom: canvasPath, renamedTo: file.path });
  window.dispatchEvent(new Event("project-links:changed"));
  return file;
}
