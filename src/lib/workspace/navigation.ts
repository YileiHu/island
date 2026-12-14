import { normalizePath } from "../paths";
import type { GrowthViewKey, LibraryRef, PaneSide, WorkspaceState, WorkspaceTab } from "./types";

export const SPLIT_MIN_RATIO = 0.25;
export const SPLIT_DEFAULT_RATIO = 0.5;

export function clampRatio(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(SPLIT_MIN_RATIO, Math.min(1 - SPLIT_MIN_RATIO, value))
    : SPLIT_DEFAULT_RATIO;
}

// Tab IDs refer only to open documents. Module entries retain the source
// page so that even the first document opened from a list has a way back.
type Page = { module: "growth"; view: GrowthViewKey }
  | { module: "library"; library: LibraryRef };
type Location = string | Page;
type Trail = { entries: Location[]; cursor: number };
const empty: Trail = { entries: [], cursor: -1 };
export interface Runtime extends WorkspaceState {
  growthView: GrowthViewKey;
  recent: string[];
  splitRatio: number;
  trails: Record<PaneSide, Trail>;
  closed: { tab: WorkspaceTab; index: number }[];
}

export function runtime(state: WorkspaceState): Runtime {
  return { ...state, growthView: "today", recent: [], splitRatio: SPLIT_DEFAULT_RATIO,
    trails: { left: empty, right: empty }, closed: [] };
}

function current(state: Runtime): Location {
  if (state.activeId) return state.activeId;
  if (state.module === "growth") return { module: state.module, view: state.growthView };
  return { module: state.module, library: state.library };
}

function same(a: Location | undefined, b: Location) {
  if (!a || typeof a === "string" || typeof b === "string") return a === b;
  if (a.module === "growth") return b.module === "growth" && a.view === b.view;
  if (b.module !== "library" || a.library.kind !== b.library.kind) return false;
  const root = (ref: LibraryRef) => ref.kind === "resources" ? ""
    : normalizePath(ref.kind === "pdf" ? ref.repoPath : ref.vaultPath);
  return root(a.library) === root(b.library);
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
  const next = { ...state, trails: { ...trails, [side]: { ...trail, cursor } } };
  if (typeof target !== "string") {
    return { ...next, activeId: null, module: target.module,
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
