/** Reorders land after the target when moving down, cross-list drops insert before it. */
export function sortableInsertion(activeIndex: number, overIndex: number) {
  return activeIndex >= 0 && activeIndex < overIndex
    ? "shadow-[inset_0_-2px_var(--accent)]"
    : "shadow-[inset_0_2px_var(--accent)]";
}
