import { libraryId } from "./api";
import { isSameOrInsidePath, normalizePath } from "./paths";
import type { Translation } from "../i18n/zh";
import type { NoteBrief } from "../shared/models";
import { makeNoteDoc, type NoteDocTab } from "./workspace/types";

// The caller resolves a standard Markdown link against the source note directory.
export async function openNoteLink(
  vaultPath: string,
  target: string,
  openFile: (tab: NoteDocTab) => void,
  showToast: (message: string, type: "success" | "error") => void,
  t: Translation,
): Promise<void> {
  if (!isSameOrInsidePath(vaultPath, target)) {
    showToast(t["global.missing"], "error");
    return;
  }
  let notes: NoteBrief[];
  try {
    notes = await window.desktop.getNoteList(libraryId(vaultPath));
  } catch {
    showToast(t["editor.linkNoteFailed"], "error");
    return;
  }
  const key = normalizePath(target);
  const found = notes.find(note => normalizePath(note.path) === key);
  if (found) openFile(makeNoteDoc(vaultPath, found.path, found.title));
  else showToast(t["global.missing"], "error");
}
