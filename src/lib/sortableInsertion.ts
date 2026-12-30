/** Reorders land after the target when moving down, cross-list drops insert before it. */
export function sortableInsertion(activeIndex: number, overIndex: number) {
  const edge = activeIndex >= 0 && activeIndex < overIndex ? "after:bottom-0" : "after:top-0";
  // An independent line stays straight inside rounded rows and preserves selection rings.
  return `relative after:pointer-events-none after:absolute after:inset-x-2 after:z-10 after:h-0.5 after:bg-accent ${edge}`;
}
