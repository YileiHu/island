import { useLayoutEffect, type RefObject } from "react";

// Session only, bounded like the workspace trails. Save while the old content
// is visible, before a shorter list can clamp its scrollTop on navigation.
const offsets = new Map<string, number>();

export function scrollPageToTop(module: "growth" | "library") {
  const pane = document.querySelector(`[data-module-page="${module}"]`);
  pane?.querySelectorAll<HTMLElement>("[data-page-scroll]").forEach(node => { node.scrollTop = 0; });
}

export function usePageScroll(ref: RefObject<HTMLDivElement | null>, key: string | null) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.dataset.pageScroll = "";
    if (!key) return () => { delete node.dataset.pageScroll; };
    node.scrollTop = offsets.get(key) ?? 0;
    const remember = () => {
      offsets.delete(key);
      offsets.set(key, node.scrollTop);
      if (offsets.size > 100) offsets.delete(offsets.keys().next().value!);
    };
    node.addEventListener("scroll", remember);
    return () => {
      delete node.dataset.pageScroll;
      node.removeEventListener("scroll", remember);
    };
  }, [ref, key]);
}
