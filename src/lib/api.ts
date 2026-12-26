import { normalizePath, relativePathInsideVault } from "./paths";
import type { DataRootLayout, DocumentAddress } from "../shared/models";
import type { DesktopAPI } from "../../electron/preload";
import { PDF_SCAN_SUPERSEDED } from "../shared/models";

/** Electron preserves the error message, not custom error properties, across invoke. */
export function isPdfScanSuperseded(error: unknown): boolean {
  return String(error).includes(PDF_SCAN_SUPERSEDED);
}

// Resolved once before mounting the workspace, like the main process profile.
export let managedDiaryRoot = "";
export let whiteboardsRoot: string;
export let pdfRoot = "";
let libraries: DataRootLayout["libraries"] = [];
export function libraryId(root:string) {
  return libraries.find(item=>normalizePath(item.root)===normalizePath(root))?.id ?? "";
}
export function noteRoot(id:string) {
  return libraries.find(item=>item.kind==="note" && item.id===id)?.root ?? "";
}
let datasetId = "";
export function documentAddress(file:string): DocumentAddress {
  for (const {id,root} of libraries) {
    const relative=relativePathInsideVault(file,root);
    if (relative) return {datasetId,repoId:id,relative};
  }
  const diary=relativePathInsideVault(file,managedDiaryRoot);
  if (diary && /^(\d{4})\/\1-\d{2}-\d{2}\.md$/.test(diary)) return {datasetId,diaryDate:diary.slice(5,-3)};
  throw Error("UNKNOWN_DOCUMENT");
}
export function documentKey(file:string) {
  for (const {id,root} of libraries) {
    const relative=relativePathInsideVault(file,root);
    if (relative) return id+"/"+normalizePath(relative);
  }
  const diary=relativePathInsideVault(file,managedDiaryRoot);
  return diary ? "diary/"+normalizePath(diary) : normalizePath(file);
}
export async function refreshLayout() {
  const layout=await window.desktop.getDataRootLayout();
  datasetId=layout.datasetId;
  whiteboardsRoot=layout.whiteboards;
  managedDiaryRoot=layout.diary;
  pdfRoot=layout.pdf;
  libraries=layout.libraries;
}
export async function loadLibraryRoots() {
  await refreshLayout();
  const lang = await window.desktop.getSetting("ui_lang");
  if (lang === "zh" || lang === "en") localStorage.setItem("ui_lang", lang);
  else await window.desktop.setSetting("ui_lang", localStorage.getItem("ui_lang") === "en" ? "en" : "zh");
}

declare global {
  interface Window {
    desktop: DesktopAPI;
  }
}
