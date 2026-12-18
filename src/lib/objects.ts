import { CalendarDays, CheckSquare, FileText, Layers, LayoutDashboard, Target, Trophy, type LucideIcon } from "lucide-react";
import { objectKey, parseObjectUri } from "../shared/objectUri";
export { objectKey } from "../shared/objectUri";
import type { Translation } from "../i18n/zh";
import type {
  FileObjectLocation, FileObjectRef, GrowthState, GrowthTask, GrowthTasksPayload,
  ObjectKind, ObjectTarget, ObjectSummary, ResolvedFileObject,
} from "../shared/models";
import { toRelativePath } from "./paths";
import { makeCanvasDoc, makeGrowthTab, makeNoteDoc, makePdfDoc, type FileTab, type WorkspaceTab } from "./workspace/types";

// Only advertise actions implemented today. Search categories and sidebar
// sections are presentation choices, not object kinds.
export const objectRegistry = {
  note: { opens: "tab", split: true, editor: "markdown" },
  pdf: { opens: "tab", split: true, editor: "reader" },
  canvas: { opens: "tab", split: true, editor: "canvas" },
  capability: { opens: "tab", split: true, editor: "detail" },
  challenge: { opens: "tab", split: true, editor: "detail" },
  artifact: { opens: "tab", split: true, editor: "detail" },
  task: { opens: "dialog", split: false, editor: "form" },
  season: { opens: "view", split: false, editor: "season" },
} as const satisfies Record<ObjectKind, { opens: string; split: boolean; editor: string }>;

export function fileLocation(tab: FileTab): FileObjectLocation {
  return tab.kind === "pdf"
    ? { kind: tab.kind, root: tab.repoPath, path: tab.repoPath + "/" + tab.relPath }
    : { kind: tab.kind, root: tab.vaultPath, path: tab.path };
}

export function fileTarget(tab: FileTab): ObjectTarget {
  const hint = fileLocation(tab);
  return { ref: tab.fileRef ?? hint, hint };
}

export function fileTab(file: ResolvedFileObject): FileTab {
  const { root, path, title, kind } = file;
  const tab = kind === "pdf" ? makePdfDoc(root, toRelativePath(path, root), title)
    : kind === "note" ? makeNoteDoc(root, path, title) : makeCanvasDoc(root, path, title);
  return { ...tab, fileRef: file.ref };
}

interface Navigation {
  openDoc: (tab: WorkspaceTab, placement?: "other") => void;
  openTask: (task: GrowthTask) => void;
  openSeason: (id: number) => void;
}

interface Entry extends ObjectSummary {
  hint?: FileObjectLocation;
  open: (nav: Navigation, placement?: "other") => void;
  task?: GrowthTask;
  capability?: GrowthState["capabilities"][number];
  challenge?: GrowthState["challenges"][number];
  artifact?: GrowthState["artifacts"][number];
  progress?: { done: number; total: number };
  body?: string;
}

export function recordCatalog(data: GrowthState | null, tasks: GrowthTasksPayload) {
  const entries = new Map<string, Entry>();
  const add = (entry: Entry) => entries.set(objectKey(entry.ref), entry);
  const progress = new Map<number, { done: number; total: number }>();
  for (const list of [tasks.open, tasks.completed]) for (const task of list) {
    if (!task.challenge) continue;
    const count = progress.get(task.challenge.id) ?? { done: 0, total: 0 };
    count.total++;
    if (task.completedAt) count.done++;
    progress.set(task.challenge.id, count);
  }
  for (const kind of ["capability", "challenge", "artifact"] as const) {
    const items = kind === "capability" ? data?.capabilities : kind === "challenge" ? data?.challenges : data?.artifacts;
    for (const item of items ?? []) {
      const title = "name" in item ? item.name : item.title;
      const detail = "name" in item ? item.evidenceDefinition : "criteria" in item
        ? [item.description, item.criteria].filter(Boolean).join(" · ") : item.note;
      const preview = "name" in item ? { capability: item } : "criteria" in item
        ? { challenge: item, progress: progress.get(item.id) } : { artifact: item };
      add({ ref: { kind, uid: item.uid }, title, detail, ...preview, body: "body" in item ? item.body : undefined, open: (nav, placement) =>
        nav.openDoc(makeGrowthTab(kind, title, item.uid), placement) });
    }
  }
  for (const item of data?.seasons ?? []) {
    add({ ref: { kind: "season", uid: item.uid }, title: item.title,
      detail: item.startDate + " – " + item.endDate, open: nav => nav.openSeason(item.id) });
  }
  for (const list of [tasks.open, tasks.completed]) for (const task of list) {
    add({ ref: { kind: "task", uid: task.uid }, title: task.title,
      detail: task.notes, task, open: nav => nav.openTask(task) });
  }
  return entries;
}

export function fileRequest(ref: FileObjectRef | FileObjectLocation, hint?: FileObjectLocation):
  [FileObjectLocation, FileObjectRef?] {
  return "path" in ref ? [ref] : [hint ?? { kind: ref.kind, root: "", path: "" }, ref];
}

// Only resolve a file hit when selected. No stat or IPC per search result.
export async function resolveObject(
  target: ObjectTarget | string, catalog: ReturnType<typeof recordCatalog>,
): Promise<Entry | null> {
  // File IDs in a URI belong to the portable sidecar. In-memory targets use
  // native file IDs. Never try one namespace after the other fails.
  let file: ResolvedFileObject | null;
  if (typeof target === "string") {
    const ref = parseObjectUri(target);
    if (!ref) return null;
    if ("uid" in ref) return catalog.get(objectKey(ref)) ?? null;
    file = await window.desktop.followObjectLink(ref);
  } else {
    if ("uid" in target.ref) return catalog.get(objectKey(target.ref)) ?? null;
    file = await window.desktop.resolveFileObject(...fileRequest(target.ref, target.hint));
  }
  if (!file) return null;
  return { ref: file.ref, hint: { kind: file.kind, root: file.root, path: file.path }, title: file.title, detail: toRelativePath(file.path, file.root),
    open: (nav, placement) => nav.openDoc(fileTab(file), placement) };
}

const objectKindIcons: Record<ObjectKind, LucideIcon> = {
  note: FileText, pdf: FileText, canvas: LayoutDashboard, task: CheckSquare,
  season: CalendarDays, capability: Layers, challenge: Target, artifact: Trophy,
};

export function objectKindIcon(kind: ObjectKind) {
  return objectKindIcons[kind];
}

export function objectKindLabel(t: Translation, kind: ObjectKind) {
  return {
    challenge: t["growth.challenges"], capability: t["growth.view.capabilities"], artifact: t["growth.artifacts"],
    season: t["growth.season.switcher"], task: t["settings.growthCountTasks"],
    note: t["insert.note"], pdf: t["global.pdf"], canvas: t["insert.canvas"],
  }[kind];
}
