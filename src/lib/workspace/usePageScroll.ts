import { useLayoutEffect, useRef, type RefObject } from "react";

// Session only, bounded like the workspace trails. Save while the old content
// is visible, before a shorter list can clamp its scrollTop on navigation.
const offsets = new Map<string, number>();

export function scrollPageToTop(module: "growth" | "library") {
  const pane = document.querySelector(`[data-module-page="${module}"]`);
  pane?.querySelectorAll<HTMLElement>("[data-page-scroll]").forEach(node => { node.scrollTop = 0; });
}

export function usePageScroll(ref: RefObject<HTMLDivElement | null>, key: string | null) {
  const binding = useRef<{ node: HTMLDivElement; key: string | null; detach: () => void } | null>(null);
  // A loading or empty view can replace the scroll element without changing
  // the page key. Rebind only when the committed node or destination changes.
  useLayoutEffect(() => {
    const node = ref.current;
    if (binding.current?.node === node && binding.current.key === key) return;
    binding.current?.detach();
    binding.current = null;
    if (!node) return;
    node.dataset.pageScroll = "";
    const remember = () => {
      if (!key) return;
      offsets.delete(key);
      offsets.set(key, node.scrollTop);
      if (offsets.size > 100) offsets.delete(offsets.keys().next().value!);
    };
    if (key) {
      node.scrollTop = offsets.get(key) ?? 0;
      node.addEventListener("scroll", remember);
    }
    binding.current = { node, key, detach: () => {
      delete node.dataset.pageScroll;
      node.removeEventListener("scroll", remember);
    } };
  });
  useLayoutEffect(() => () => {
    binding.current?.detach();
    binding.current = null;
  }, []);
}
