import type { VaultEntry } from "../../types";
import { fileLocation } from "../objects";
import { isSameOrInsidePath, normalizePath } from "../paths";
import { growthTabId, makeNoteDoc, makePdfDoc, makeSystemTab, type FileTab } from "./types";

export const WORKSPACE_KEY = "workspace_v2";

// Called only when v2 is absent. The original settings remain an immutable
// recovery copy, never consulted by v2 restore or subsequent saves.
export async function migrateWorkspace(vaults: VaultEntry[], repo: string, diary: string) {
  const old = await window.desktop.getSetting("workspace_v1");
  const snapshot = old ? JSON.parse(old) : { version: 1, tabs: [] };
  if (snapshot?.version !== 1 || !Array.isArray(snapshot.tabs)) throw Error("INVALID_OLD_WORKSPACE");
  if (!old) {
    async function collect(root: string, pdf: boolean) {
      const raw = await window.desktop.getSetting((pdf ? "pdf_tabs_" : "note_tabs_") + root);
      if (!raw) return;
      const { paths, active } = JSON.parse(raw);
      if (!Array.isArray(paths)) return;
      for (const path of paths) {
        if (typeof path !== "string") continue;
        const tab = pdf ? makePdfDoc(root, path, "") : makeNoteDoc(root, path, "");
        snapshot.tabs.push(tab);
        if (typeof active === "string" && normalizePath(active) === normalizePath(path)) snapshot.activeId ??= tab.id;
      }
    }
    for (const vault of vaults) if (!vault.private) await collect(vault.path, false);
    if (repo) await collect(repo, true);
  }
  if (!snapshot.activeId && (snapshot.module === "settings" || snapshot.module === "changelog")) {
    const tab = makeSystemTab(snapshot.module);
    snapshot.tabs.push(tab);
    snapshot.activeId = tab.id;
    snapshot.module = "growth";
  }
  const ids = new Map<string, string>();
  let growth: Awaited<ReturnType<typeof window.desktop.getGrowthState>> | undefined;
  const tabs = [];
  for (const tab of snapshot.tabs) {
    if (!tab || typeof tab !== "object") continue;
    if (tab.kind === "growth" && !("uid" in tab)) {
      growth ??= await window.desktop.getGrowthState();
      const list = tab.detailKind === "capability" ? growth.capabilities
        : tab.detailKind === "challenge" ? growth.challenges : tab.detailKind === "artifact" ? growth.artifacts : [];
      const item = list.find(row => row.id === tab.entityId && row.createdAt === tab.createdAt);
      if (!item) continue;
      tab.uid = item.uid;
      ids.set(growthTabId(tab.detailKind, String(tab.entityId)), growthTabId(tab.detailKind, tab.uid));
    } else if (tab.kind === "note" && typeof tab.path === "string" && isSameOrInsidePath(diary, tab.path)) {
      tab.origin = "diary";
      delete tab.fileRef;
    } else if (["note", "canvas", "pdf"].includes(tab.kind) && !("fileRef" in tab)) {
      if (tab.origin === "diary") continue;
      if (tab.kind === "pdf" && (typeof tab.relPath !== "string" || !tab.relPath
        || /^[a-z]:|^[\\/]/i.test(tab.relPath) || tab.relPath.split(/[\\/]/).includes(".."))) continue;
      const location = fileLocation(tab as FileTab);
      if (!location.root || !location.path) continue;
      const file = await window.desktop.resolveFileObject(location);
      if (!file) continue;
      tab.fileRef = file.ref;
    }
    if (tab.kind === "growth") {
      const { kind, detailKind, uid, title } = tab;
      tabs.push({ kind, detailKind, uid, title });
    } else tabs.push(tab);
  }
  const remap = (id: string) => ids.get(id) ?? id;
  const split = snapshot.split;
  const result = JSON.stringify({ ...snapshot, version: 2, tabs, activeId: remap(snapshot.activeId),
    split: split && { ...split, leftId: remap(split.leftId), rightId: remap(split.rightId) } });
  await window.desktop.setSetting(WORKSPACE_KEY, result);
  return result;
}
