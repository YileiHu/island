import { pointerWithin, type CollisionDetection, type Over } from "@dnd-kit/core";

// dnd-kit measures a target's whole rectangle, including parts clipped by
// a scrollport. Only inspect actual hits, never every row on pointer move.
export const visibleLibraryHits: CollisionDetection = args => {
  const point = args.pointerCoordinates;
  if (!point) return [];
  return pointerWithin(args).filter(hit => {
    const node: HTMLElement | null = hit.data?.droppableContainer?.node.current;
    if (!node || node.closest("[inert]")) return false;
    const viewport = node.closest("[data-drop-viewport]");
    if (!viewport) return true;
    const { left, right, top, bottom } = viewport.getBoundingClientRect();
    return point.x >= left && point.x < right && point.y >= top && point.y < bottom;
  });
};

// The empty string is the ungrouped divider, distinct from a non-tab hit.
export function noteIndexTarget(over: Over) {
  const data = over.data.current;
  return data?.kind === "note-index" && typeof data.id === "string" ? data.id : null;
}
