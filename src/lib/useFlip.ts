import { useLayoutEffect, useRef, type RefObject } from "react";
import { animateMotion, motionDurationMs, motionEasing, prefersReducedMotion } from "./motion";

const LIMIT = 80;
type Row = { element: HTMLElement; x: number; y: number; width: number; height: number };
type Running = { animation: Animation; exit?: HTMLElement };

// A positioned scroll container is the common origin even when rows move
// between sections. Layout offsets ignore scrolling and in-flight transforms.
function measure(element: HTMLElement, root: HTMLElement): Row | null {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = element;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return node ? { element, x, y, width: element.offsetWidth, height: element.offsetHeight } : null;
}

function stop(running: Map<string, Running>, id: string) {
  const item = running.get(id);
  if (!item) return;
  running.delete(id);
  item.animation.cancel();
  item.exit?.remove();
}

function clear(running: Map<string, Running>) {
  for (const id of running.keys()) stop(running, id);
}

// Only explicitly marked presentation rows. DOM copies have no React
// handlers. Keep them inert and out of measurement, including during undo.
function exitPreview(row: Row, root: HTMLElement) {
  if (!row.element.hasAttribute("data-flip-exit") || row.element.isConnected ||
      row.y + row.height <= root.scrollTop || row.y >= root.scrollTop + root.clientHeight) return;
  const copy = row.element.cloneNode(true) as HTMLElement;
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.removeAttribute("data-flip-id");
  copy.removeAttribute("data-flip-exit");
  for (const node of copy.querySelectorAll("[id], [data-tooltip]")) {
    node.removeAttribute("id");
    node.removeAttribute("data-tooltip");
  }
  Object.assign(copy.style, {
    position: "absolute", top: row.y + "px", left: row.x + "px", margin: "0",
    width: row.width + "px", height: row.height + "px", pointerEvents: "none",
  });
  root.append(copy);
  return copy;
}

/** For short non-virtual lists. Use one owner across groups, with unique IDs. */
export function useFlip<T extends HTMLElement>(
  ref: RefObject<T | null>,
  { grouped = false, resetKey }: { grouped?: boolean; resetKey?: unknown } = {},
) {
  const previous = useRef<Map<string, Row> | null>(null);
  const running = useRef(new Map<string, Running>());

  useLayoutEffect(() => () => {
    clear(running.current);
    previous.current = null;
  }, [resetKey]);

  useLayoutEffect(() => {
    const root = ref.current;
    const active = running.current;
    const before = previous.current;
    const reset = () => {
      clear(active);
      previous.current = null;
    };
    if (!root || prefersReducedMotion() || root.closest("[inert]") ||
        !root.checkVisibility({ visibilityProperty: true }) || document.hidden) return reset();

    if (!grouped && root.childElementCount > LIMIT) return reset();
    const rows = root.querySelectorAll<HTMLElement>(grouped ? "[data-flip-id]" : ":scope > [data-flip-id]");
    if (rows.length > LIMIT) return reset();
    const next = new Map<string, Row>();
    for (const element of rows) {
      const id = element.dataset.flipId;
      if (!id || element.closest("[inert]")) continue;
      const row = measure(element, root);
      if (row && row.height) next.set(id, row);
    }
    previous.current = next;
    if (!before || document.documentElement.dataset.vtDir) return clear(active);
    // No mass entrance after a refresh. A re-sort keeps the same keys.
    let inserted = 0;
    for (const id of next.keys()) {
      if (!before.has(id) && ++inserted > 5) return clear(active);
    }

    const viewportHeight = root.clientHeight;
    const top = root.scrollTop;
    const bottom = top + viewportHeight;
    const changes: [string, HTMLElement, Keyframe][] = [];
    for (const [id, row] of next) {
      // Undo can restore a row while its inert copy is still fading.
      // Start from that copy's remaining ink and location.
      const pending = active.get(id);
      const old = before.get(id) ?? (pending?.exit && measure(pending.exit, root));
      const visible = row.y + row.height > top && row.y < bottom;
      const wasVisible = old && old.y + old.height > top && old.y < bottom;
      if (!visible && !wasVisible) {
        stop(active, id);
        continue;
      }
      if (!old) {
        changes.push([id, row.element, { opacity: 0, transform: "translateY(4px)" }]);
        continue;
      }
      if (old.x === row.x && old.y === row.y && old.element === row.element) continue;
      // Most reorders need layout offsets only. Sample the compositor
      // transform and opacity just for animations interrupted mid-stroke.
      let x = old.x - row.x;
      let y = old.y - row.y;
      const from: Keyframe = {};
      if (pending && old.element.isConnected) {
        const style = getComputedStyle(old.element);
        if (style.transform !== "none") {
          const matrix = new DOMMatrixReadOnly(style.transform);
          x += matrix.m41;
          y += matrix.m42;
        }
        from.opacity = style.opacity;
      }
      if (Math.abs(y) > viewportHeight) from.opacity = 0;
      else if (x || y) from.transform = `translate(${x}px, ${y}px)`;
      else if (!pending) continue;
      changes.push([id, row.element, from]);
    }
    const removed = [...before].filter(([id]) => !next.has(id));
    if (!changes.length && !removed.length) return;
    const duration = motionDurationMs("base");
    const easing = motionEasing("out");
    const play = (id: string, element: HTMLElement, frames: Keyframe[], exit = false) => {
      stop(active, id);
      const animation = animateMotion(element, frames, {
        duration: exit ? motionDurationMs("press") : duration,
        easing: exit ? motionEasing("in") : easing,
      });
      active.set(id, { animation, exit: exit ? element : undefined });
      const done = () => {
        if (active.get(id)?.animation !== animation) return;
        active.delete(id);
        if (exit) element.remove();
      };
      void animation.finished.then(done, done);
    };
    for (const [id, old] of removed) {
      stop(active, id);
      if (removed.length !== 1) continue;
      const preview = exitPreview(old, root);
      if (preview) play(id, preview, [{ opacity: 1 }, { opacity: 0 }], true);
    }
    for (const [id, element, from] of changes) play(id, element, [from, {}]);
  });
}
