import { CalendarDays, CheckSquare, FileText, Images, Layers, LayoutDashboard, Target, Trophy, type LucideIcon } from "lucide-react";
import { objectKey, parseObjectUri } from "../shared/objectUri";
export { objectKey } from "../shared/objectUri";
import type { Translation } from "../i18n/zh";
import type {
  FileObjectLocation, LocalFileObjectRef, GrowthState, GrowthTask, GrowthTasksPayload,
  ObjectKind, ObjectTarget, ObjectSummary, RecordObjectRef, ResolvedFileObject,
} from "../shared/models";
import { toRelativePath } from "./paths";
import { makeCanvasDoc, makeNoteDoc, makePdfDoc, type FileTab } from "./workspace/types";

import { plainTextExcerpt } from "./growth";
import { recordFields } from "../shared/recordFields";

export const objectRegistry = {
  media: { split: false, excerpt: false },
  note: { split: true, excerpt: true },
  pdf: { split: true, excerpt: true },
  canvas: { split: true, excerpt: true },
  capability: { split: true, excerpt: true },
  challenge: { split: true, excerpt: true },
  artifact: { split: true, excerpt: true },
  task: { split: false, excerpt: true },
  season: { split: false, excerpt: false },
} as const satisfies Record<ObjectKind, { split: boolean; excerpt: boolean }>;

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
  return { ...tab, fileRef: file.ref, address:file.address };
}

function catalogContent(item: Parameters<typeof recordFields>[0]) {
  const fields = recordFields(item);
  const summary = fields.find(f => f.summary);
  return { detail: summary?.format === "markdown" ? plainTextExcerpt(summary.text, 180) : summary?.text.slice(0, 180),
    fields: fields.filter(f => f.searchable && f.text).map(f => ({ ...f, lower: f.text.toLowerCase() })) };
}

interface RecordEntry extends ObjectSummary {
  ref: RecordObjectRef;
  fields: ReturnType<typeof catalogContent>["fields"];
  season?: GrowthState["seasons"][number];
  task?: GrowthTask;
  capability?: GrowthState["capabilities"][number];
  challenge?: GrowthState["challenges"][number];
  artifact?: GrowthState["artifacts"][number];
  progress?: { done: number; total: number };
  body?: string;
}

export function recordCatalog(data: GrowthState | null, tasks: GrowthTasksPayload) {
  const entries = new Map<string, RecordEntry>();
  const add = (entry: RecordEntry) => entries.set(objectKey(entry.ref), entry);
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
      const preview = "name" in item ? { capability: item } : "description" in item
        ? { challenge: item, progress: progress.get(item.id) } : { artifact: item };
      add({ ref: { kind, uid: item.uid }, title, ...catalogContent(item), ...preview,
        body: "body" in item ? item.body : undefined });
    }
  }
  for (const item of data?.seasons ?? []) {
    add({ ref: { kind: "season", uid: item.uid }, title: item.title,
      ...catalogContent(item), season: item });
  }
  for (const list of [tasks.open, tasks.completed]) for (const task of list) {
    add({ ref: { kind: "task", uid: task.uid }, title: task.title,
      ...catalogContent(task), task });
  }
  return entries;
}

export function fileRequest(ref: LocalFileObjectRef | FileObjectLocation, hint?: FileObjectLocation):
  [FileObjectLocation, LocalFileObjectRef?] {
  return "path" in ref ? [ref] : [hint ?? { kind: ref.kind, root: "", path: "" }, ref];
}

export async function resolveTargetFile({ ref, hint }: ObjectTarget) {
  if ("uid" in ref || ref.kind === "media") return null;
  return window.desktop.resolveFileObject(...fileRequest(ref, hint));
}

// Only resolve a file hit when selected. No stat or IPC per search result.
export async function resolveObject(target: ObjectTarget | string) {
  // File IDs in a URI belong to the portable sidecar. In-memory targets use
  // native file IDs. Never try one namespace after the other fails.
  if (typeof target === "string") {
    const ref = parseObjectUri(target);
    if (!ref || "uid" in ref) return ref;
    if (ref.kind === "media") return window.desktop.resolveMedia(ref);
    return window.desktop.followObjectLink(ref);
  }
  if (target.ref.kind === "media") return window.desktop.resolveMedia(target.ref);
  return "uid" in target.ref ? target.ref : resolveTargetFile(target);
}

const objectKindIcons: Record<ObjectKind, LucideIcon> = {
  media: Images,
  note: FileText, pdf: FileText, canvas: LayoutDashboard, task: CheckSquare,
  season: CalendarDays, capability: Layers, challenge: Target, artifact: Trophy,
};

export function objectKindIcon(kind: ObjectKind) {
  return objectKindIcons[kind];
}

export function objectKindLabel(t: Translation, kind: ObjectKind) {
  return {
    media: t["gallery.library"],
    challenge: t["growth.challenges"], capability: t["growth.view.capabilities"], artifact: t["growth.artifacts"],
    season: t["growth.season.switcher"], task: t["growth.challenge.tasks"],
    note: t["insert.note"], pdf: t["global.pdf"], canvas: t["insert.canvas"],
  }[kind];
}
