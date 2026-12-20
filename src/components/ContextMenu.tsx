import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MenuRows, MARGIN, scrollStyle, keepMenuItemFromTakingFocus, type MenuItem, type Placement } from "./MenuRows";

export type { MenuItem } from "./MenuRows";

export const contextMenuClass = "bg-elevated border border-strong rounded-control shadow-popover p-1 min-w-[180px]";

interface Props {
  items: MenuItem[];
  position: { x: number; y: number };
  onClose: () => void;
  exiting?: boolean;
  preserveFocus?: boolean;
}

// Clamp horizontally, flip above the cursor when there is no room below, and
// cap the height (making the menu scroll) when it fits on neither side.
function placeAtPoint(x: number, y: number, width: number, height: number): Placement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(MARGIN, Math.min(x, vw - width - MARGIN));
  const roomBelow = vh - y - MARGIN;
  const roomAbove = y - MARGIN;
  let top = y;
  let maxHeight: number | undefined;
  let flipY = false;

  if (height > roomBelow) {
    if (height <= roomAbove) {
      top = y - height;
      flipY = true;
    } else if (roomAbove > roomBelow) {
      top = MARGIN;
      maxHeight = Math.max(0, roomAbove);
      flipY = true;
    } else {
      maxHeight = Math.max(0, roomBelow);
    }
  }
  return { left, top, maxHeight, maxWidth: vw - MARGIN * 2, flipY };
}

export default function ContextMenu({ items, position, onClose, exiting = false, preserveFocus = false }: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement>({ left: position.x, top: position.y, flipY: false });
  const [ready, setReady] = useState(false);
  // Measure before showing to avoid a flash at the unadjusted position.
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    el.style.maxHeight = "none";
    el.style.overflowY = "visible";
    setPlacement(placeAtPoint(position.x, position.y, el.offsetWidth, el.offsetHeight));
    setReady(true);
  }, [position.x, position.y, items]);

  useEffect(() => {
    if (exiting) return;
    // Any pointer button (left/right/middle) pressed outside the menu dismisses
    // it, like a native modal menu. Capture phase so inner handlers can't
    // swallow the event; presses inside the menu (or its portaled submenu)
    // are ignored so their click actions still run.
    const handlePointerDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest("[data-menu-root]")) return;
      onClose();
    };
    // Capture phase: consume Escape before a parent Modal's listener runs.
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    const handleResize = () => onClose();
    // Scrolling the content behind the menu dismisses it — the menu is
    // anchored to the cursor, so it would otherwise float over shifted text.
    // Scrolling the menu (or its portaled submenu) itself must not close it.
    // Capture phase: scroll doesn't bubble, but capture reaches descendants.
    const handleScroll = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-menu-root]")) return;
      onClose();
    };
    window.addEventListener("resize", handleResize);
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("scroll", handleScroll, true);
    document.addEventListener("keydown", handleKey, true);
    return () => {
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("scroll", handleScroll, true);
      document.removeEventListener("keydown", handleKey, true);
    };
  }, [onClose, exiting]);

  return (
    <div
      inert={exiting}
      ref={menuRef}
      data-menu-root=""
      data-glass-surface
      className={`fixed z-context ${contextMenuClass} ${
        exiting ? "motion-exit" : placement.flipY ? "motion-menu-up" : "motion-menu"
      }`}
      style={{
        left: placement.left,
        top: placement.top,
        ...scrollStyle(placement),
        visibility: ready ? "visible" : "hidden",
      }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={preserveFocus ? keepMenuItemFromTakingFocus : undefined}
    >
      <MenuRows exiting={exiting} key={position.x + "," + position.y} items={items} onClose={onClose} preserveFocus={preserveFocus} />
    </div>
  );
}
