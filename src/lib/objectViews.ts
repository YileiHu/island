import type { VaultEntry } from "../types";
import type { FileTab, LibraryRef, NoteDocTab } from "./workspace/types";
import type { createCanvasParser } from "./canvas/parseCache";
import type {
  GrowthState, GrowthTasksPayload,
  PdfDocument, CanvasFile,
} from "../shared/models";
import { bucketGrowthTasks } from "./taskDates";
import { defaultGrowthSeason, seasonArtifacts } from "./growth";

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
export function queryToday(tasks: GrowthTasksPayload, today: string) {
  return { today, tasks, buckets: bucketGrowthTasks(tasks.open, today) };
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
