import { normalizePath } from "../paths";
import type { GrowthViewKey, LibraryRef, PaneSide, WorkspaceState, WorkspaceTab } from "./types";

export const SPLIT_MIN_RATIO = 0.25;
export const SPLIT_DEFAULT_RATIO = 0.5;

export function clampRatio(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(SPLIT_MIN_RATIO, Math.min(1 - SPLIT_MIN_RATIO, value))
    : SPLIT_DEFAULT_RATIO;
}

export interface ViewFilters {
  domainId: number | null;
  lens: "all" | "season";
  year: number | null;
  month: string | null;
}

export function viewFilters(raw?: Partial<ViewFilters>): ViewFilters {
  const year = raw?.year === null || (typeof raw?.year === "number" && Number.isInteger(raw.year)
    && raw.year > 1900 && raw.year <= 9999) ? raw.year : new Date().getFullYear();
  return {
    year,
    month: year && typeof raw?.month === "string" && raw.month.startsWith(year + "-")
      && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.month) ? raw.month : null,
    lens: raw?.lens === "season" ? "season" : "all",
    domainId: typeof raw?.domainId === "number" && Number.isSafeInteger(raw.domainId) && raw.domainId > 0 ? raw.domainId : null,
  };
}

// Tab IDs refer only to open documents. Module entries retain the source
// page so that even the first document opened from a list has a way back.
type Page = { module: "growth"; view: GrowthViewKey; filters: ViewFilters; seasonUid: string | null }
  | { module: "library"; library: LibraryRef; collectionId?: string | null };
type Location = string | Page;
type Trail = { entries: Location[]; cursor: number };
const empty: Trail = { entries: [], cursor: -1 };
export interface Runtime extends WorkspaceState {
  filters: ViewFilters;
  growthView: GrowthViewKey;
  seasonUid: string | null;
  // undefined while the source is loading, null for the all-items page.
  collectionId?: string | null;
  restoringCollection?: boolean;
  recent: string[];
  splitRatio: number;
  trails: Record<PaneSide, Trail>;
  closed: { tab: WorkspaceTab; index: number }[];
}

export function runtime(state: WorkspaceState): Runtime {
  return { ...state, filters: viewFilters(), growthView: "today", seasonUid: null, recent: [], splitRatio: SPLIT_DEFAULT_RATIO,
    trails: { left: empty, right: empty }, closed: [] };
}

function current(state: Runtime): Location {
  if (state.activeId) return state.activeId;
  if (state.module === "growth") return { module: state.module, view: state.growthView, filters: state.filters, seasonUid: state.seasonUid };
  return { module: state.module, library: state.library, collectionId: state.collectionId };
}

function same(a: Location | undefined, b: Location) {
  if (!a || typeof a === "string" || typeof b === "string") return a === b;
  if (a.module === "growth") return b.module === "growth" && a.view === b.view && (a.view !== "challenges" || a.seasonUid === b.seasonUid);
  if (b.module !== "library") return false;
  return sameLibrary(a.library, b.library) && a.collectionId === b.collectionId;
}

export function sameLibrary(a: LibraryRef, b: LibraryRef) {
  const root = (ref: LibraryRef) => ref.kind === "gallery" ? "" : normalizePath(ref.kind === "pdf" ? ref.repoPath : ref.vaultPath);
  return a === b || (a.kind === b.kind && root(a) === root(b));
}

// Exact page match (unlike `same`, seasonUid matters for every growth view) so
// an in-place resolution can skip a no-op write.
function samePageEntry(a: Location, b: Location): boolean {
  if (typeof a === "string" || typeof b === "string") return a === b;
  if (a.module !== b.module) return false;
  if (a.module === "growth" && b.module === "growth") {
    return a.filters === b.filters && a.view === b.view && a.seasonUid === b.seasonUid;
  }
  if (a.module === "library" && b.module === "library") {
    return sameLibrary(a.library, b.library) && a.collectionId === b.collectionId;
  }
  return false;
}

// Resolve a delayed selection in place. A load or replay must not truncate
// forward history: replace only the cursor entry, and only when it is still
// the same kind of page (never overwrite a tab id or another module's page).
export function resolvePage(state: Runtime): Runtime {
  const side = state.split?.focused ?? "left";
  const trail = state.trails[side];
  if (trail.cursor < 0) return state;
  const page = current(state);
  const entry = trail.entries[trail.cursor];
  if (typeof entry === "string" || typeof page === "string" || entry.module !== page.module) return state;
  if (samePageEntry(entry, page)) return state;
  const entries = trail.entries.slice();
  entries[trail.cursor] = page;
  return { ...state, trails: { ...state.trails, [side]: { ...trail, entries } } };
}

export function renameHistory(state: Runtime, id: string, nextId: string) {
  if (id === nextId) return state;
  const rename = (key: string) => key === id ? nextId : key;
  const trail = ({ entries, cursor }: Trail) => ({
    entries: entries.map(item => typeof item === "string" ? rename(item) : item), cursor,
  });
  return { ...state, recent: state.recent.map(rename),
    trails: { left: trail(state.trails.left), right: trail(state.trails.right) },
  };
}

function filterTrail(trail: Trail, keep: (item: Location) => boolean): Trail {
  const entries = trail.entries.filter(keep);
  if (entries.length === trail.entries.length) return trail;
  return { entries, cursor: trail.entries.slice(0, trail.cursor + 1).filter(keep).length - 1 };
}

export function forgetLibraries(state: Runtime, removed: (library: LibraryRef) => boolean): Runtime {
  const keep = (item: Location) => typeof item === "string" || item.module !== "library" || !removed(item.library);
  const left = filterTrail(state.trails.left, keep);
  const right = filterTrail(state.trails.right, keep);
  if (left === state.trails.left && right === state.trails.right) return state;
  return { ...state, trails: { left, right } };
}

function remember(state: Runtime, open?: Set<string>) {
  const recent = state.recent.filter(id => id !== state.activeId && (!open || open.has(id)));
  if (state.activeId) recent.unshift(state.activeId);
  return { ...state, recent };
}

function visit(trail: Trail, destination: Location): Trail {
  if (same(trail.entries[trail.cursor], destination)) return trail;
  const entries = [...trail.entries.slice(0, trail.cursor + 1), destination].slice(-100);
  return { entries, cursor: entries.length - 1 };
}

// The focused trail tracks the visible page, even when a module covers a
// mounted split. A focus change alone must not visit the other pane's tab.
export function track(prev: Runtime, next: Runtime): Runtime {
  if (next.activeId || next.module !== "library" || !sameLibrary(prev.library, next.library)) {
    if (next.collectionId !== undefined || next.restoringCollection) {
      next = { ...next, collectionId: undefined, restoringCollection: false };
    }
  }
  const destination = current(next);
  if (next.tabs === prev.tabs && next.split === prev.split && same(current(prev), destination)
    && next.hydrated === prev.hydrated) return next;
  const open = new Set(next.tabs.map(tab => tab.id));
  const closed = next.closed.filter(entry => !open.has(entry.tab.id));
  const keep = (entry: Location) => typeof entry !== "string" || open.has(entry);
  let left = filterTrail(next.trails.left, keep);
  let right = filterTrail(next.trails.right, keep);
  const old = prev.split;
  const split = next.split;
  if (!old && split) {
    const source = prev.activeId ?? prev.recent[0];
    if (split.rightId === source || (!source && split.focused === "right")) {
      right = left;
      left = empty;
    }
  } else if (old && (split?.leftId === old.rightId ||
    (!split && (next.activeId === old.rightId || (!next.activeId && old.focused === "right"))))) {
    [left, right] = [right, left];
  }
  if (split) {
    // Opening a document beside an existing one from a list gives the new
    // pane its own return path. Never copy the opposite document's history.
    if (!prev.activeId && next.activeId && prev.hydrated) {
      if (split.focused === "left") left = visit(left, current(prev));
      else right = visit(right, current(prev));
    }
    left = visit(left, split.focused === "left" ? destination : split.leftId);
    right = visit(right, split.focused === "right" ? destination : split.rightId);
  } else {
    left = visit(left, destination);
    right = empty;
  }
  return remember({ ...next, closed, trails: { left, right } }, open);
}

function historyIndex(state: Runtime, step: -1 | 1) {
  const { split, trails } = state;
  const side = split?.focused ?? "left";
  const other = split && (side === "left" ? split.rightId : split.leftId);
  const { entries, cursor } = trails[side];
  const here = current(state);
  for (let i = cursor + step; i >= 0 && i < entries.length; i += step) {
    if (entries[i] !== other && !same(entries[i], here)) return i;
  }
  return -1;
}

export function canNavigate(state: Runtime, step: -1 | 1) {
  return historyIndex(state, step) !== -1;
}

export function navigate(state: Runtime, step: -1 | 1): Runtime {
  const cursor = historyIndex(state, step);
  if (cursor < 0) return state;
  const { split, trails } = state;
  const side = split?.focused ?? "left";
  const trail = trails[side];
  const target = trail.entries[cursor];
  const next = { ...state, collectionId: undefined, restoringCollection: false, trails: { ...trails, [side]: { ...trail, cursor } } };
  if (typeof target !== "string") {
    return { ...next, activeId: null, module: target.module,
      filters: target.module !== "growth" ? state.filters
        : target.view === "capabilities" ? { ...state.filters, domainId: target.filters.domainId, lens: target.filters.lens }
        : target.view === "chronicle" ? { ...state.filters, year: target.filters.year, month: target.filters.month }
        : state.filters,
      seasonUid: target.module === "growth" ? target.seasonUid : state.seasonUid,
      collectionId: target.module === "library" ? target.collectionId : undefined,
      restoringCollection: target.module === "library" && target.collectionId !== undefined,
      library: target.module === "library" ? target.library : state.library,
      growthView: target.module === "growth" ? target.view : state.growthView,
    };
  }
  return remember({ ...next, activeId: target,
    split: split && { ...split, [side === "left" ? "leftId" : "rightId"]: target },
  });
}

export function place(state: Runtime, id: string, side?: PaneSide): Runtime {
  const { split, tabs } = state;
  const target = side ?? (split?.focused === "right" ? "left" : "right");
  const anchor = split
    ? (target === "left" ? split.rightId : split.leftId)
    : state.activeId;
  const other = anchor && anchor !== id ? anchor
    : split ? (target === "left" ? split.leftId : split.rightId)
    : state.recent.find(key => key !== id)
      ?? tabs.find(tab => tab.id !== id)?.id;
  if (!other) return { ...state, activeId: id };
  return { ...state, activeId: id, split: {
    focused: target, leftId: target === "left" ? id : other, rightId: target === "right" ? id : other,
  } };
}
