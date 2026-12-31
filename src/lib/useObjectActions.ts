import { menuGroups } from "./menuGroups";
import type { MenuItem } from "../components/MenuRows";
import { normalizePath, relativePathInsideVault } from "./paths";
import { dateKey } from "./dates";
import { diaryDateFromPath } from "./diaryVault";
import type { FileViewSource } from "./objectViews";
import { makeGrowthTab, makeNoteDoc, type FileTab, growthTabId, type GrowthDetailKind, type GrowthTab } from "./workspace/types";
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Images, Link2 } from "lucide-react";
import { useT } from "../i18n";
import { fileTab, fileTarget, objectKey, recordCatalog, resolveObject, objectRegistry } from "./objects";
import { clearPreviewRequests } from "./objectPreviews";
import { clearObjectDrag, menuIcon, objectMenu, objectUri, PropertiesIcon, type ObjectTarget } from "./objectLinks";
import { useToast } from "./toast";
import { useVaultLock } from "./vaultLock";
import { useWorkspace } from "./workspace/WorkspaceProvider";
import type { DiaryEntrySummary, GrowthState, GrowthTasksPayload, GrowthTask, MediaRef } from "../shared/models";

export function canSplitTab(open: ReadonlySet<string>, id: string) {
  return open.size > 1 || (open.size === 1 && !open.has(id));
}

export const ObjectActions = createContext<ReturnType<typeof useObjectController> | null>(null);

export function useObjectActions() {
  const value = useContext(ObjectActions);
  if (!value) throw Error("ObjectActions provider is missing");
  return value;
}

export function useObjectController(source: {
  data: GrowthState | null;
  tasks: GrowthTasksPayload;
  properties: (target: FileTab | MediaRef) => void;
  openTask: (task: GrowthTask) => void;
  openNewTask: () => void;
  openSeason: (id?: number) => void;
  journal: (date?: string | null, index?: boolean) => void;
}, files: FileViewSource) {
  const { state, openDoc, openDocumentIds, setLibrary, showModule } = useWorkspace();
  const lock = useVaultLock();
  const { epoch } = lock;
  const catalog = useMemo(() => recordCatalog(source.data, source.tasks), [source.data, source.tasks]);
  const { t } = useT();
  const toast = useToast();
  const [relations, showRelations] = useState<ObjectTarget | null>(null);
  const [media, showMedia] = useState<{ items: { ref: MediaRef; alt?: string }[]; index: number } | null>(null);
  const [locateMedia, setLocateMedia] = useState<MediaRef | null>(null);
  const relationScope = JSON.stringify([epoch, files.pdf.repoPath, state.diaryVaultPath,
    files.vaults.map(v => v.path)]);
  // Menus and editor callbacks can outlive a render. Read only committed data,
  // and never reuse a callback after leaving its scope (even if the root returns).
  const scope = useMemo(() => Symbol(relationScope), [relationScope]);
  const snapshot = { scope, source, catalog, openDoc, openDocumentIds };
  const latest = useRef<typeof snapshot | null>(null);
  useLayoutEffect(() => {
    latest.current = snapshot;
    return () => { latest.current = null; };
  });
  function current() {
    return latest.current?.scope === scope ? latest.current : null;
  }
  useLayoutEffect(() => {
    clearObjectDrag();
    clearPreviewRequests();
    showRelations(null);
    showMedia(null);
    setLocateMedia(null);
  }, [scope]);
  // Tasks and seasons have no tabs. Keep only their stable keys in memory.
  const [recentRecords, setRecentRecords] = useState<string[]>([]);
  function remember(key: string) {
    setRecentRecords(previous => [key, ...previous.filter(k => k !== key)].slice(0, 6));
  }
  function report(error: unknown, fallback = t["global.missing"]) {
    const message = String(error);
    if (message.includes("MEDIA_OFFLINE")) return toast(t["gallery.referenceMissing"], "error");
    toast(message.includes("LINK_ROOT_CONFLICT") ? t["object.conflict"]
      : message.includes("LINK_INDEX_INVALID") ? t["object.invalidIndex"]
      : message.includes("LINK_FILE_CONFLICT") ? t["object.fileConflict"] : fallback, "error");
  }
  async function lookup(target: ObjectTarget | string) {
    if (!current()) return;
    try {
      const result = await resolveObject(target);
      const live = current();
      if (!live) return;
      if (!result) throw Error((typeof target === "string" ? target.startsWith("island://media/") : target.ref.kind === "media")
        ? "MEDIA_OFFLINE" : "OBJECT_MISSING");
      if ("uid" in result) {
        const record = live.catalog.get(objectKey(result));
        if (!record) throw Error("OBJECT_MISSING");
        return { ref: record.ref, title: record.title };
      }
      if (!("root" in result)) return { ref: result.ref, title: result.title };
      const { ref, title, kind, root, path } = result;
      return { ref, title, hint: { kind, root, path } };
    } catch (error) {
      if (current()) report(error);
    }
  }
  async function openProperties(target: ObjectTarget | string, close?: () => void) {
    if (!current()) return;
    const entry = typeof target !== "string" && target.ref.kind === "media" ? { ref: target.ref } : await lookup(target);
    const live = current();
    if (!entry || !live) return;
    if (entry.ref.kind === "task") {
      const task = live.catalog.get(objectKey(entry.ref))?.task;
      if (!task) return report(null);
      close?.();
      live.source.openTask(task);
      return;
    }
    close?.();
    if ("uid" in entry.ref) showRelations({ ref: entry.ref });
    else if (entry.ref.kind === "media") live.source.properties(entry.ref);
    else if ("hint" in entry && entry.hint && "title" in entry)
      live.source.properties(fileTab({ ...entry.hint, ref: entry.ref, title: entry.title }));
  }
  function propertyItems(kind: ObjectTarget["ref"]["kind"], target: ObjectTarget | string, close?: () => void): MenuItem[] {
    // A task's primary open command already leads to its properties.
    if (kind === "task") return [];
    return [{ label: t["properties.open"], icon: menuIcon(PropertiesIcon), onClick: () => void openProperties(target, close) }];
  }
  function referenceNavigation(trackRecent: boolean) {
    async function openTarget(target: ObjectTarget | string, other = false, ready = () => true) {
      const entry = await lookup(target);
      if (!entry || !current() || !ready()) return;
      const live = current();
      if (!live) return;
      let tab: FileTab | GrowthTab;
      if (entry.hint) {
        tab = fileTab({ ...entry.hint, ref: entry.ref, title: entry.title });
      } else if (entry.ref.kind === "media") {
        showMedia({ items: [{ ref: entry.ref }], index: 0 });
        return;
      } else {
        // Resolve again by UID at dispatch, never by a captured task or season ID.
        const { kind, uid } = entry.ref;
        const key = objectKey(entry.ref);
        const record = live.catalog.get(key);
        if (!record) return report(null);
        if (kind === "task" || kind === "season") {
          if (kind === "task" && record.task) live.source.openTask(record.task);
          else if (kind === "season" && record.season) live.source.openSeason(record.season.id);
          else return report(null);
          if (trackRecent) remember(key);
          return;
        }
        tab = makeGrowthTab(kind, record.title, uid);
      }
      const split = other && objectRegistry[entry.ref.kind].split && canSplitTab(live.openDocumentIds, tab.id);
      live.openDoc(tab, split ? "other" : undefined);
    }
    function referenceMenu(uri: string, kind: ObjectTarget["ref"]["kind"]) {
      const sections: { navigation: MenuItem[]; links: MenuItem[] } = objectMenu(kind, menuLabels, other => void openTarget(uri, other), () => void copyUri(uri), !!state.activeId);
      if (kind === "media") sections.navigation.push({
        label: t["gallery.locate"], icon: menuIcon(Images), onClick: () => void lookup(uri).then(entry => {
          if (entry?.ref.kind !== "media" || !current()) return;
          setLocateMedia(entry.ref);
          setLibrary({ kind: "gallery" });
          showModule("library");
        }),
      });
      sections.links.push(...propertyItems(kind, uri));
      return sections;
    }
    return { openTarget, referenceMenu };
  }
  const { openTarget, referenceMenu } = referenceNavigation(true);
  // Private references resolve public targets without adding task/season suggestions.
  const privateNavigation = referenceNavigation(false);
  async function link(target: ObjectTarget) {
    if (!current()) return;
    try {
      const uri = await objectUri(target);
      const live = current();
      if (!live) return;
      if ("uid" in target.ref && !live.catalog.has(objectKey(target.ref))) throw Error("OBJECT_MISSING");
      return uri;
    } catch (error) {
      if (current()) report(error, t["object.copyFailed"]);
    }
  }
  async function copy(target: ObjectTarget) {
    const uri = await link(target);
    if (uri) await copyUri(uri);
  }
  async function copyUri(uri: string) {
    if (!current()) return;
    try {
      await navigator.clipboard.writeText(uri);
      if (current()) toast(t["blockToolbar.copied"], "success");
    } catch { if (current()) toast(t["embed.copyFailed"], "error"); }
  }
  const menuLabels = { open: t["embed.open"], split: t["workspace.openSplit"], copy: t["object.copy"], properties: t["properties.open"] };
  function menuSections(target: ObjectTarget, open: (other: boolean) => void = other => void openTarget(target, other),
    canSplit = !!state.activeId, close?: () => void, leave?: (next: () => void) => void) {
    const { navigation, links } = objectMenu(target.ref.kind, menuLabels,
      open, () => void copy(target), canSplit);
    const info = propertyItems(target.ref.kind, target, close);
    const guarded = info.map(item => {
      const run = item.onClick;
      return leave && run ? { ...item, onClick: () => leave(run) } : item;
    });
    return { navigation, links: [...links, ...guarded] };
  }
  function menu(...args: Parameters<typeof menuSections>) {
    const { navigation, links } = menuSections(...args);
    return menuGroups(navigation, links);
  }
  function isDiaryRoot(root: string) {
    return !!state.diaryVaultPath && normalizePath(root)===normalizePath(state.diaryVaultPath);
  }
  function openFile(tab: FileTab) {
    if (!current() || (tab.kind === "note" && tab.origin === "diary")) return;
    if (tab.kind !== "pdf" && isDiaryRoot(tab.vaultPath)) {
      if (!lock.isLocked(tab.vaultPath)) openDoc(tab);
      return;
    }
    void openTarget(fileTarget(tab));
  }

  // Diary locations are short-lived and never enter catalog, recents or URI handling.
  async function openDiary(root: string, entry: Pick<DiaryEntrySummary, "date" | "path" | "title">, inTab = false) {
    if (!current()) return;
    if (!relativePathInsideVault(entry.path, root) || diaryDateFromPath(entry.path) !== entry.date) return;
    const vault = await window.desktop.getDiaryVaultState().catch(() => null);
    const live = current();
    if (!live || !vault?.exists || !vault.private || vault.locked ||
      normalizePath(root) !== normalizePath(vault.path)) return;
    if (inTab && entry.date !== dateKey(new Date())) {
      live.openDoc(makeNoteDoc(vault.path, entry.path, entry.title, "diary"));
    } else live.source.journal(entry.date);
  }

  function recentRecord(tab: GrowthTab) {
    return catalog.get(objectKey({ kind: tab.detailKind, uid: tab.uid }));
  }
  function recordMenu(kind: GrowthDetailKind, item: { uid: string }, actions: MenuItem[] = [], remove?: MenuItem) {
    const { navigation, links } = menuSections({ ref: { kind, uid: item.uid } }, undefined, canSplitTab(openDocumentIds, growthTabId(kind, item.uid)));
    return menuGroups(navigation, actions, links, remove ? [remove] : []);
  }
  function taskMenu(task: GrowthTask) {
    const target: ObjectTarget = { ref: { kind: "task", uid: task.uid } };
    return [{ label: menuLabels.copy, icon: menuIcon(Link2), onClick: () => void copy(target) }];
  }
  function openRecord(kind: GrowthDetailKind | "task" | "season", item: { uid: string }) {
    void openTarget({ ref: { kind, uid: item.uid } });
  }
  const records = {
    openTask: (item: GrowthTask) => openRecord("task", item),
    openChallenge: (item: { uid: string }) => openRecord("challenge", item),
    openArtifact: (item: { uid: string }) => openRecord("artifact", item),
    openCapability: (item: { uid: string }) => openRecord("capability", item),
    openCapabilityById: (id: number) => {
      const item = source.data?.capabilities.find(cap => cap.id === id);
      if (item) openRecord("capability", item);
    },
    openSeason: (id: number | null) => {
      const item = source.data?.seasons.find(season => season.id === id);
      if (item) openRecord("season", item);
      else if (id === null) current()?.source.openSeason();
    },
  };
  return {
    openProperties, files, records, snapshot: source.data, tasks: source.tasks, media, showMedia, locateMedia, setLocateMedia,
    isDiaryRoot, openFile, openDiary, recentRecord, recordMenu, taskMenu,
    newTask: () => source.openNewTask(), today: () => source.journal(), journal: source.journal,
    relationScope, relations, showRelations, lookup, openTarget, referenceMenu, privateNavigation,
    link, copy, menu, menuSections, catalog, recentRecords, report,
  };
}
