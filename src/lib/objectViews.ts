import type { VaultEntry } from "../types";
import type { FileTab, LibraryRef, NoteDocTab } from "./workspace/types";
import type { createCanvasParser } from "./canvas/parseCache";
import type {
  GrowthState, GrowthTasksPayload, GrowthArtifact, GrowthChronicleEntry,
  NoteBrief, PdfDocument, CanvasFile,
} from "../shared/models";
import { searchScore } from "../shared/search";
import { noteKey, normalizePath, toRelativePath } from "./paths";
import { localDateFromStamp } from "./dates";
import { bucketGrowthTasks } from "./taskDates";
import { currentGrowthSeason, defaultGrowthSeason, seasonArtifacts } from "./growth";

export interface FileViewSource {
  vaults: VaultEntry[];
  pdf: { documents: PdfDocument[]; repoPath: string; loaded: boolean };
  canvas: { files: CanvasFile[]; parse: ReturnType<typeof createCanvasParser>["parse"] };
  visitLibrary: (library: LibraryRef, path?: string) => void;
  owner: (tab: FileTab) => { name: string } | null | undefined;
  renamed: (tab: NoteDocTab, path: string) => void;
}

// Queries retain the original records for editing. No catalog writes, path
// resolution or permission changes during filtering.
export function queryToday(seasons: GrowthState["seasons"], tasks: GrowthTasksPayload, today: string) {
  return { today, tasks, buckets: bucketGrowthTasks(tasks.open, today), currentSeason: currentGrowthSeason(seasons, today) };
}

export function querySeason({ seasons, challenges, artifacts }: Pick<GrowthState, "seasons" | "challenges" | "artifacts">,
  id: number | null) {
  const activeSeason = seasons.find(item => item.id === id) ?? defaultGrowthSeason(seasons);
  return {
    activeSeason,
    seasonChallenges: activeSeason ? challenges.filter(item => item.seasonId === activeSeason.id) : challenges,
    seasonArtifacts: activeSeason ? seasonArtifacts(artifacts, challenges, activeSeason) : artifacts,
  };
}

export function seasonCapabilities(challenges: GrowthState["challenges"], seasonId?: number) {
  if (seasonId === undefined) return null;
  const ids = new Set<number>();
  for (const item of challenges) {
    if (item.seasonId === seasonId && item.capabilityId !== null) ids.add(item.capabilityId);
  }
  return ids;
}

export function queryCapabilities({ domains, capabilities }: Pick<GrowthState, "domains" | "capabilities">,
  domainId: number | null, inSeason: Set<number> | null) {
  const shownDomains = domains.filter(domain => domainId === null || domain.id === domainId);
  const visible = capabilities.filter(item => (domainId === null || item.domainId === domainId)
    && (!inSeason || inSeason.has(item.id)));
  const domainGroups = shownDomains.map(domain => ({
    domain, rows: visible.filter(item => item.domainId === domain.id).sort((a, b) => b.level - a.level),
  })).filter(group => group.rows.length);
  return { shownDomains, visible, domainGroups };
}

export const artifactDateKey = (artifact: GrowthArtifact) => artifact.createdOn ?? localDateFromStamp(artifact.createdAt);
export const entryYear = (entry: GrowthChronicleEntry) => Number(entry.month.slice(0, 4));

// Annual notes and moments are local to this snapshot. Neither integer IDs
// nor years are portable addresses. Private diary data stays outside it.
export function queryChronicle({ seasons, annualNotes, chronicleEntries, artifacts, challenges }:
  Pick<GrowthState, "seasons" | "annualNotes" | "chronicleEntries" | "artifacts" | "challenges">,
  completed: GrowthTasksPayload["completed"], year: number | null) {
  if (year === null) {
    return { shownSeasons: seasons, selectedNote: null, selectedEntries: [], selectedArtifacts: [],
      passed: 0, resolved: 0, tasksDone: 0 };
  }
  const prefix = year + "-";
  const resolved = challenges.filter(item => item.status !== "open" && item.resolvedOn?.startsWith(prefix));
  return {
    shownSeasons: seasons.filter(item => item.startDate <= prefix + "12-31" && item.endDate >= prefix + "01-01"),
    selectedNote: annualNotes.find(note => note.year === year) ?? null,
    selectedEntries: chronicleEntries.filter(item => entryYear(item) === year),
    selectedArtifacts: artifacts.filter(item => artifactDateKey(item).startsWith(prefix)),
    passed: resolved.filter(item => item.status === "passed").length,
    resolved: resolved.length,
    tasksDone: completed.filter(item => item.completedAt && localDateFromStamp(item.completedAt).startsWith(prefix)).length,
  };
}

export function queryNotes(notes: NoteBrief[], root: string, collections: ReadonlyMap<string, { name: string }>) {
  const rows = notes.map(note => ({ note, owner: collections.get(noteKey(toRelativePath(note.path, root)))?.name }));
  rows.sort(({ note: a, owner: left }, { note: b, owner: right }) => {
    if (left === undefined && right !== undefined) return -1;
    if (left !== undefined && right === undefined) return 1;
    return (left ?? "").localeCompare(right ?? "") || a.title.localeCompare(b.title);
  });
  return rows.map(row => row.note);
}

export function queryPdfs(visible: PdfDocument[], paths?: string[]) {
  if (!paths) return visible;
  const included = new Set(paths.map(normalizePath));
  return visible.filter(doc => included.has(normalizePath(doc.relPath)));
}

export function queryCanvases(files: CanvasFile[], terms: string[]) {
  return files.filter(file => !terms.length || searchScore(terms, file.title, "") >= 0)
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
}
