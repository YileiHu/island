import type { CanvasTarget } from "./canvas/model";
import { normalizePath, relativePathInsideVault } from "./paths";
import { dateKey } from "./dates";
import { diaryDateFromPath } from "./diaryVault";
import type { FileViewSource } from "./objectViews";
import { makeNoteDoc, type FileTab, growthTabId, type GrowthDetailKind, type GrowthTab } from "./workspace/types";
import { resolveGrowthTab } from "./workspace/tabRegistry";
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link2, Network, Plus } from "lucide-react";
import { useT } from "../i18n";
import { fileTarget, objectKey, recordCatalog, resolveObject, objectRegistry } from "./objects";
import { clearObjectDrag, menuIcon, objectMenu, objectUri, type ObjectTarget } from "./objectLinks";
import { useToast } from "./toast";
import { useVaultLock } from "./vaultLock";
import { useWorkspace } from "./workspace/WorkspaceProvider";
import type { DiaryEntrySummary, GrowthState, GrowthTasksPayload, GrowthTask } from "../shared/models";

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
  openTask: (task: GrowthTask) => void;
  openNewTask: (defaults?: { relatedUri: string }) => void;
  openSeason: (id?: number) => void;
  today: () => void;
  diary: () => void;
}, files: FileViewSource) {
  const { state, openDoc, openDocumentIds } = useWorkspace();
  const lock = useVaultLock();
  const { epoch } = lock;
  const catalog = useMemo(() => recordCatalog(source.data, source.tasks), [source.data, source.tasks]);
  const { t } = useT();
  const toast = useToast();
  const [relations, showRelations] = useState<ObjectTarget | null>(null);
  const relationScope = JSON.stringify([epoch, files.pdf.repoPath, state.diaryVaultPath,
    files.vaults.map(v => [v.path, v.private])]);
  const valid = useRef(0);
  useLayoutEffect(() => {
    clearObjectDrag();
    showRelations(null);
    return () => { valid.current++; };
  }, [relationScope]);
  // Tasks and seasons have no tabs. Keep only their stable keys in memory.
  const [recentRecords, setRecentRecords] = useState<string[]>([]);
  function remember(key: string) {
    setRecentRecords(previous => [key, ...previous.filter(k => k !== key)].slice(0, 6));
  }
  const navigation = {
    openDoc,
    openTask: (task: GrowthTask) => {
      remember(objectKey({ kind: "task", uid: task.uid }));
      source.openTask(task);
    },
    openSeason: (id: number) => {
      const season = source.data?.seasons.find(item => item.id === id);
      if (season) remember(objectKey({ kind: "season", uid: season.uid }));
      source.openSeason(id);
    },
  };
  function report(error: unknown, fallback = t["global.missing"]) {
    const message = String(error);
    toast(message.includes("LINK_ROOT_CONFLICT") ? t["object.conflict"]
      : message.includes("LINK_INDEX_INVALID") ? t["object.invalidIndex"]
      : message.includes("LINK_FILE_CONFLICT") ? t["object.fileConflict"] : fallback, "error");
  }
  async function lookup(target: ObjectTarget | string) {
    const revision = valid.current;
    try {
      const entry = await resolveObject(target, catalog);
      if (revision !== valid.current) return;
      if (!entry) throw Error("OBJECT_MISSING");
      return entry;
    } catch (error) {
      if (revision === valid.current) report(error);
    }
  }
  function referenceNavigation(nav: typeof navigation) {
    async function openTarget(target: ObjectTarget | string, other = false, ready = () => true) {
      const entry = await lookup(target);
      if (entry && ready()) entry.open(nav, other && objectRegistry[entry.ref.kind].split ? "other" : undefined);
    }
    function referenceMenu(uri: string, kind: ObjectTarget["ref"]["kind"]) {
      return objectMenu(kind, menuLabels, other => void openTarget(uri, other), () => void copyUri(uri), !!state.activeId);
    }
    return { openTarget, referenceMenu };
  }
  const { openTarget, referenceMenu } = referenceNavigation(navigation);
  // Private references resolve public targets without adding task/season suggestions.
  const privateNavigation = referenceNavigation({ openDoc, openTask: source.openTask, openSeason: source.openSeason });
  async function link(target: ObjectTarget) {
    const revision = valid.current;
    try {
      if ("uid" in target.ref && !catalog.has(objectKey(target.ref))) throw Error();
      const uri = await objectUri(target);
      if (revision === valid.current) return uri;
    } catch (error) { report(error, t["object.copyFailed"]); }
  }
  async function copy(target: ObjectTarget) {
    const uri = await link(target);
    if (uri) await copyUri(uri);
  }
  async function copyUri(uri: string) {
    try {
      await navigator.clipboard.writeText(uri);
      toast(t["blockToolbar.copied"], "success");
    } catch { toast(t["embed.copyFailed"], "error"); }
  }
  async function relatedTask(target: ObjectTarget) {
    const uri = await link(target);
    if (!uri) return;
    showRelations(null);
    source.openNewTask({ relatedUri: uri });
  }
  function relationMenu(target: ObjectTarget, close?: () => void) {
    return [
      { label: t["relations.title"], icon: menuIcon(Network), onClick: () => { close?.(); showRelations(target); } },
      { label: t["relations.task"], icon: menuIcon(Plus), onClick: () => { close?.(); void relatedTask(target); } },
    ];
  }
  const menuLabels = { open: t["embed.open"], split: t["workspace.openSplit"], copy: t["object.copy"] };
  function menu(target: ObjectTarget, open: (other: boolean) => void = other => void openTarget(target, other), canSplit = !!state.activeId, close?: () => void) {
    return [...objectMenu(target.ref.kind, menuLabels,
      open, () => void copy(target), canSplit), ...relationMenu(target, close)];
  }
  function isPrivateRoot(root: string) {
    return lock.isPrivate(root) || files.vaults.some(v => v.private && normalizePath(v.path) === normalizePath(root));
  }
  function openFile(tab: FileTab) {
    if (tab.kind === "note" && tab.origin === "diary") return;
    if (tab.kind !== "pdf" && isPrivateRoot(tab.vaultPath)) {
      if (!lock.isLocked(tab.vaultPath)) openDoc(tab);
      return;
    }
    void openTarget(fileTarget(tab));
  }

  // Diary locations are short-lived and never enter catalog, recents or URI handling.
  async function openDiary(root: string, entry: Pick<DiaryEntrySummary, "date" | "path" | "title">) {
    const revision = valid.current;
    if (!relativePathInsideVault(entry.path, root) || diaryDateFromPath(entry.path) !== entry.date) return;
    const vault = await window.desktop.getDiaryVaultState().catch(() => null);
    if (revision !== valid.current || !vault?.exists || !vault.private || vault.locked ||
      normalizePath(root) !== normalizePath(vault.path)) return;
    if (entry.date === dateKey(new Date())) source.today();
    else openDoc(makeNoteDoc(vault.path, entry.path, entry.title, "diary"));
  }

  function openBinding(target: CanvasTarget) {
    if (target.kind === "object") void openTarget(target.uri);
    else void window.desktop.openUrl(target.url);
  }

  function recentRecord(tab: GrowthTab) {
    const { selected, challenge, artifact } = resolveGrowthTab(source.data, tab);
    const item = selected ?? challenge ?? artifact;
    return item && catalog.get(objectKey({ kind: tab.detailKind, uid: item.uid }));
  }
  function recordMenu(kind: GrowthDetailKind, item: { uid: string }) {
    return menu({ ref: { kind, uid: item.uid } }, undefined, canSplitTab(openDocumentIds, growthTabId(kind, item.uid)));
  }
  function taskMenu(task: GrowthTask) {
    const target: ObjectTarget = { ref: { kind: "task", uid: task.uid } };
    return [...relationMenu(target), { label: menuLabels.copy, icon: menuIcon(Link2), onClick: () => void copy(target) }];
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
      else if (id === null) source.openSeason();
    },
  };
  return {
    files, records, snapshot: source.data, tasks: source.tasks,
    isPrivateRoot, openFile, openDiary, openBinding, recentRecord, recordMenu, taskMenu,
    newTask: () => source.openNewTask(), today: source.today, diary: source.diary,
    relationScope, relations, showRelations, relatedTask, lookup, openTarget, referenceMenu, privateNavigation,
    link, copy, menu, catalog, recentRecords, report,
  };
}
