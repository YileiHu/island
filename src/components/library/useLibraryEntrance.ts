import { createContext, useCallback, useContext, useLayoutEffect, useRef } from "react";
import { animateViewEntrance } from "../../lib/motion";

type Destination = { source: string; sourceIndex: number; collection: string | null; index: number };

// History lives above the keyed pane, but only the child knows when its
// requested rows have replaced the previous read-only view.
export function useLibraryMotion(source: string, sourceIndex: number, visible: boolean, pending: boolean) {
  const previous = useRef<Destination | null>(null);
  const cancel = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    if (!visible) previous.current = null;
    // The keyed child can remount (including StrictMode's effect replay).
    // Let the persistent view own cancellation across those mounts.
    return () => {
      cancel.current?.();
      cancel.current = undefined;
    };
  }, [visible]);

  return useCallback((node: HTMLDivElement, collection: string | null, index: number) => {
    if (!visible || pending) return;
    const before = previous.current;
    previous.current = { source, sourceIndex, collection, index };
    if (!before || document.hidden) return;
    const changedSource = before.source !== source;
    if (!changedSource && before.collection === collection) return;
    cancel.current?.();
    const sideways = !changedSource && (!before.collection || !collection);
    const direction = Math.sign(changedSource ? sourceIndex - before.sourceIndex : index - before.index) || 1;
    const x = sideways ? (collection ? 14 : -14) : 0;
    const y = sideways ? 0 : direction * (changedSource ? 12 : 9);
    cancel.current = animateViewEntrance(node, x, y, 0.82);
  }, [visible, pending, source, sourceIndex]);
}

export const LibraryEntranceContext = createContext<ReturnType<typeof useLibraryMotion> | null>(null);

export function useLibraryEntrance(
  ready: boolean, id: string | null | undefined, index: number, measure?: (node: HTMLDivElement | null) => void,
) {
  const enter = useContext(LibraryEntranceContext);
  const pane = useRef<HTMLDivElement>(null);
  const bind = useCallback((node: HTMLDivElement | null) => {
    pane.current = node;
    measure?.(node);
  }, [measure]);
  useLayoutEffect(() => {
    if (ready && pane.current) enter?.(pane.current, id || null, index);
  }, [enter, ready, id, index]);
  return bind;
}
