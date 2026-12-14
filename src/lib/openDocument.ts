import type { Translation } from "../i18n/zh";
import type { NoteBrief } from "../shared/models";
import { makeCanvasDoc, makeNoteDoc, makePdfDoc, type WorkspaceTab } from "./workspace/types";
import { resolveNoteTarget } from "../components/editor/linkResolver";
import type { EmbedOpenTarget } from "../components/embeds/model";

/**
 * Resolve a wikilink against a vault and open (or create) the note tab.
 * Shared by the document pane and the diary's embedded editor so a link
 * behaves the same in both places.
 */
export async function openNoteWikilink(
  vaultPath: string,
  target: string,
  openDoc: (tab: WorkspaceTab) => void,
  showToast: (message: string, type: "success" | "error") => void,
  t: Translation,
): Promise<void> {
  let notes: NoteBrief[];
  try {
    notes = await window.desktop.getNoteList(vaultPath);
  } catch {
    showToast(t["editor.linkNoteFailed"], "error");
    return;
  }
  const found = resolveNoteTarget(target, vaultPath, notes);
  if (found) {
    openDoc(makeNoteDoc(vaultPath, found.path, found.title));
    return;
  }
  const title = target.split("#")[0].trim().replace(/\.md$/i, "");
  if (!title) return;
  if (/\.\w{1,5}$/i.test(target) && !/\.md$/i.test(target)) return;
  try {
    const created = await window.desktop.createNote(vaultPath, title);
    openDoc(makeNoteDoc(vaultPath, created.path, created.title));
    showToast(t["editor.linkNoteCreated"].replace("{name}", created.title), "success");
  } catch {
    showToast(t["editor.linkNoteFailed"], "error");
  }
}

/** Open an embed target in the workspace, or hand external URLs to the OS. */
export function openEmbedTarget(
  vaultPath: string,
  target: EmbedOpenTarget,
  openDoc: (tab: WorkspaceTab) => void,
  openUrl: (url: string) => void,
): void {
  if (target.kind === "canvas") {
    openDoc(makeCanvasDoc(vaultPath, target.path, target.title));
    return;
  }
  if (target.kind === "note") {
    openDoc(makeNoteDoc(vaultPath, target.path, target.title));
    return;
  }
  if (target.kind === "pdf") {
    openDoc(makePdfDoc(target.repoPath, target.relPath, target.title));
    return;
  }
  openUrl(target.url);
}
