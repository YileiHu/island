import { useLayoutEffect, type RefObject } from "react";

// Session only, bounded like the workspace trails. Save while the old content
// is visible, before a shorter list can clamp its scrollTop on navigation.
const offsets = new Map<string, number>();

export function usePageScroll(ref: RefObject<HTMLDivElement | null>, key: string | null) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !key) return;
    node.scrollTop = offsets.get(key) ?? 0;
    const remember = () => {
      offsets.delete(key);
      offsets.set(key, node.scrollTop);
      if (offsets.size > 100) offsets.delete(offsets.keys().next().value!);
    };
    node.addEventListener("scroll", remember);
    return () => node.removeEventListener("scroll", remember);
  }, [ref, key]);
}
