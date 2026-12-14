import type { GrowthState } from "../../shared/models";
import { BookOpen, FileText, Flag, Frame, Images, Megaphone, Radar, Settings, type LucideIcon } from "lucide-react";
import type { Translation } from "../../i18n/zh";
import { relKey } from "../../components/pdf/types";
import { diaryTabTitle, isDiaryNoteTab } from "../diaryVault";
import { isSameOrInsidePath, normalizePath } from "../paths";
import {
  makeCanvasDoc, makeGrowthTab, makeNoteDoc, makePdfDoc, makeSystemTab, type SystemPage, type GrowthTab, type LibraryRef, type ModuleId, type WorkspaceTab,
} from "./types";

export function resolveGrowthTab(data: GrowthState | null, tab: GrowthTab) {
  const matches = (item: { id: number; createdAt: string }) =>
    item.id === tab.entityId && item.createdAt === tab.createdAt;
  return {
    selected: tab.detailKind === "capability" ? data?.capabilities.find(matches) : undefined,
    challenge: tab.detailKind === "challenge" ? data?.challenges.find(matches) : undefined,
    artifact: tab.detailKind === "artifact" ? data?.artifacts.find(matches) : undefined,
  };
}

export const SYSTEM_PAGES = {
  changelog: { icon: Megaphone, title: "changelog.title" },
  settings: { icon: Settings, title: "nav.settings" },
} as const satisfies Record<SystemPage, { icon: LucideIcon; title: keyof Translation }>;

interface RestoreContext {
  resume: boolean;
  noteMaps: Map<string, Map<string, string>>;
  canvasMaps: Map<string, Map<string, string>>;
  pdfRepoPath: string;
  pdfTitles: Map<string, string>;
  diaryVaultPath: string;
  diaryRestorePath: string;
}

export interface TabPatch { title?: string; path?: string; relPath?: string }
type Source = { module: Exclude<ModuleId, "library"> | null; subtitle: string }
  | { module: "library"; library: LibraryRef; itemPath: string };
interface TabDefinition<T extends WorkspaceTab> {
  icon: (tab: T) => LucideIcon;
  label?: (tab: T) => keyof Translation;
  describe: (tab: T, diaryPath: string) => Source;
  update: (tab: T, patch: TabPatch) => T;
  reopen: (tab: T) => Promise<T | null>;
  serialize: (tab: T) => Omit<T, "id"> | null;
  restore: (raw: Record<string, unknown>, context: RestoreContext) => T | null;
  keepMounted?: boolean;
  belongsToVault?: (tab: T, root: string) => boolean;
}

function inVault(tab: { vaultPath: string; path: string }, root: string) {
  return normalizePath(tab.vaultPath) === normalizePath(root) || isSameOrInsidePath(root, tab.path);
}

// Adding a kind requires a complete definition. Never infer PDF from an unknown kind.
type Definitions = { [K in WorkspaceTab["kind"]]: TabDefinition<Extract<WorkspaceTab, { kind: K }>> };
const definitions: Definitions = {
  system: {
    icon: tab => SYSTEM_PAGES[tab.page].icon,
    describe: () => ({ module: null, subtitle: "" }),
    keepMounted: true,
    update: tab => tab,
    reopen: async tab => makeSystemTab(tab.page),
    serialize: ({ kind, page }) => ({ kind, page }),
    restore: ({ page }, { resume }) => resume && (page === "settings" || page === "changelog")
      ? makeSystemTab(page) : null,
  },
  growth: {
    icon: ({ detailKind }) => ({ capability: Radar, challenge: Flag, artifact: Images })[detailKind],
    label: ({ detailKind }) => detailKind === "capability" ? "growth.capabilityDetailTitle"
      : detailKind === "challenge" ? "growth.challengeDetailTitle" : "growth.artifactDetailTitle",
    describe: () => ({ module: "growth", subtitle: "" }),
    update: (tab, patch) => ({ ...tab, title: patch.title ?? tab.title }),
    reopen: async tab => {
      const { selected, challenge, artifact } = resolveGrowthTab(await window.desktop.getGrowthState(), tab);
      const title = selected?.name ?? challenge?.title ?? artifact?.title;
      return title === undefined ? null : { ...tab, title };
    },
    serialize: ({ kind, detailKind, entityId, createdAt, title }) => ({ kind, detailKind, entityId, createdAt, title }),
    // GrowthProvider reconciles against the first successful snapshot. A failed
    // load must not invalidate otherwise recoverable tabs.
    restore: ({ detailKind, entityId, createdAt, title }) => {
      if (detailKind !== "capability" && detailKind !== "challenge" && detailKind !== "artifact") return null;
      if (typeof entityId !== "number" || !Number.isSafeInteger(entityId) || entityId <= 0
        || typeof createdAt !== "string" || typeof title !== "string") return null;
      return makeGrowthTab(detailKind, entityId, createdAt, title);
    },
  },
  note: {
    icon: () => FileText,
    reopen: async tab => { await window.desktop.readNote(tab.path); return tab; },
    describe: (tab, diaryPath) => isDiaryNoteTab(tab, diaryPath)
      ? { module: "growth", subtitle: tab.path }
      : { module: "library", library: { kind: "note", vaultPath: tab.vaultPath }, itemPath: tab.path },
    belongsToVault: inVault,
    update: (tab, patch) => makeNoteDoc(tab.vaultPath, patch.path ?? tab.path, patch.title ?? tab.title, tab.origin),
    serialize: ({ kind, vaultPath, path, title, origin }) => ({ kind, vaultPath, path, title, origin }),
    restore: ({ vaultPath, path, origin }, { noteMaps, diaryVaultPath, diaryRestorePath }) => {
      if (typeof vaultPath !== "string" || typeof path !== "string") return null;
      if (diaryVaultPath && isSameOrInsidePath(diaryVaultPath, path)) {
        return diaryRestorePath === diaryVaultPath
          ? makeNoteDoc(diaryRestorePath, path, diaryTabTitle(path), "diary") : null;
      }
      const title = noteMaps.get(normalizePath(vaultPath))?.get(normalizePath(path));
      return title ? makeNoteDoc(vaultPath, path, title, origin === "diary" ? "diary" : undefined) : null;
    },
  },
  canvas: {
    icon: () => Frame,
    reopen: async tab => { await window.desktop.readCanvas(tab.path); return tab; },
    describe: (tab) => ({ module: "library", library: { kind: "canvas", vaultPath: tab.vaultPath }, itemPath: tab.path }),
    belongsToVault: inVault,
    update: (tab, patch) => makeCanvasDoc(tab.vaultPath, patch.path ?? tab.path, patch.title ?? tab.title),
    serialize: ({ kind, vaultPath, path, title }) => ({ kind, vaultPath, path, title }),
    restore: ({ vaultPath, path }, { canvasMaps }) => {
      if (typeof vaultPath !== "string" || typeof path !== "string") return null;
      const title = canvasMaps.get(normalizePath(vaultPath))?.get(normalizePath(path));
      return title ? makeCanvasDoc(vaultPath, path, title) : null;
    },
  },
  pdf: {
    icon: () => BookOpen,
    reopen: async tab => {
      const repo = await window.desktop.getPdfState();
      if (!repo.exists || !repo.repoPath || normalizePath(repo.repoPath) !== normalizePath(tab.repoPath)) return null;
      const file = (await window.desktop.listPdfs()).find(doc => relKey(doc.relPath) === relKey(tab.relPath));
      return file ? { ...tab, title: file.title } : null;
    },
    describe: (tab) => ({ module: "library", library: { kind: "pdf", repoPath: tab.repoPath }, itemPath: tab.relPath }),
    update: (tab, patch) => makePdfDoc(tab.repoPath, patch.relPath ?? tab.relPath, patch.title ?? tab.title),
    serialize: ({ kind, repoPath, relPath, title }) => ({ kind, repoPath, relPath, title }),
    restore: ({ repoPath, relPath }, { pdfRepoPath, pdfTitles }) => {
      if (typeof relPath !== "string") return null;
      if (typeof repoPath === "string" && normalizePath(repoPath) !== normalizePath(pdfRepoPath)) return null;
      const title = pdfTitles.get(relKey(relPath));
      return title ? makePdfDoc(pdfRepoPath, relPath, title) : null;
    },
  },
};

export function restoreTab(raw: unknown, context: RestoreContext): WorkspaceTab | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const kind = record.kind;
  if (typeof kind !== "string" || !Object.prototype.hasOwnProperty.call(definitions, kind)) return null;
  return definitions[kind as keyof Definitions].restore(record, context);
}

// Bind the discriminator and its value together at this one dispatch boundary.
export function tabBehavior(tab: WorkspaceTab) {
  const definition = definitions[tab.kind] as TabDefinition<WorkspaceTab>;
  return {
    icon: definition.icon(tab),
    title: (t: Translation) => tab.kind === "system" ? t[SYSTEM_PAGES[tab.page].title] : tab.title,
    keepMounted: definition.keepMounted === true,
    label: definition.label?.(tab),
    describe: (diaryPath: string) => {
      const source = definition.describe(tab, diaryPath);
      return source.module === "library" ? { ...source, subtitle: source.itemPath } : source;
    },
    update: (patch: TabPatch) => definition.update(tab, patch),
    reopen: () => definition.reopen(tab),
    serialize: () => definition.serialize(tab),
    belongsToVault: (root: string) => definition.belongsToVault?.(tab, root) ?? false,
  };
}
