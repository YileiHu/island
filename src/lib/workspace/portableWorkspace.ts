import type { FileObjectRef } from "../../shared/models";
import { formatObjectUri, parseObjectUri } from "../../shared/objectUri";
import { isDiaryDate } from "../../shared/diary";
import { diaryDateFromPath } from "../diaryVault";
import { fileLocation, fileTab } from "../objects";
import { restoreTab, tabBehavior } from "./tabRegistry";
import type { FileTab, WorkspaceTab } from "./types";

// Runtime identity and portable identity have the same shape but different domains.
const links = new WeakMap<FileObjectRef, string>();

export function needsLink(tab: WorkspaceTab): tab is FileTab & { fileRef: FileObjectRef } {
  return tab.kind !== "growth" && tab.kind !== "system" && !(tab.kind === "note" && tab.origin === "diary")
    && !!tab.fileRef && !links.has(tab.fileRef);
}

const pending = new WeakMap<FileObjectRef, Promise<void>>();

export function bindTab(tab: FileTab & { fileRef: FileObjectRef }) {
  const ref = tab.fileRef;
  const existing = pending.get(ref);
  if (existing) return existing;
  const request = window.desktop.copyObjectLink(fileLocation(tab), ref).then(link => {
    if (!link) throw Error("UNRESOLVED_TAB");
    links.set(ref, formatObjectUri(link));
  }).finally(() => pending.delete(ref));
  pending.set(ref, request);
  return request;
}

export function portableTab(tab: WorkspaceTab) {
  if (tab.kind === "system" || tab.kind === "growth") return tabBehavior(tab).serialize();
  if (tab.kind === "note" && tab.origin === "diary") return { date: diaryDateFromPath(tab.path) };
  const uri = tab.fileRef && links.get(tab.fileRef);
  return uri ? { uri } : null;
}

export async function restorePortableTab(raw: unknown, context: Parameters<typeof restoreTab>[1]) {
  if (!raw || typeof raw !== "object") return null;
  if ("uri" in raw && typeof raw.uri === "string") {
    const ref = parseObjectUri(raw.uri);
    if (!ref || "uid" in ref) return null;
    const file = await window.desktop.followObjectLink(ref);
    if (!file) return null;
    links.set(file.ref, raw.uri);
    return fileTab(file);
  }
  if ("date" in raw && typeof raw.date === "string" && isDiaryDate(raw.date) && context.diaryRestorePath) {
    return restoreTab({ kind: "note", origin: "diary",
      path: context.diaryRestorePath + "/" + raw.date.slice(0, 4) + "/" + raw.date + ".md" }, context);
  }
  return "kind" in raw && (raw.kind === "system" || raw.kind === "growth") ? restoreTab(raw, context) : null;
}
