import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useT } from "../i18n";
import { resizeSeparator } from "../lib/resizeSeparator";
import IslandHorizon from "./IslandHorizon";

interface SidebarProps {
  children: ReactNode;
  footer?: ReactNode;
  // Let the body fill the remaining height instead of scrolling as one block,
  // so an inner list can stretch to the bottom edge.
  fill?: boolean;
}

const MIN_WIDTH = 160;
const DEFAULT_WIDTH = 192;
const MAX_WIDTH = 400;
const STORAGE_KEY = "ui_sidebar_width";

function clampWidth(value: number): number {
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, value));
}

// Every module shares one width.
function readStoredWidth(): number {
  const value = Number(localStorage.getItem(STORAGE_KEY));
  return Number.isFinite(value) && value >= MIN_WIDTH && value <= MAX_WIDTH ? value : DEFAULT_WIDTH;
}

let sharedWidth = readStoredWidth();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setSharedWidth(next: number, persist: boolean) {
  const clamped = clampWidth(next);
  if (clamped !== sharedWidth) {
    sharedWidth = clamped;
    listeners.forEach((listener) => listener());
  }
  if (persist) localStorage.setItem(STORAGE_KEY, String(sharedWidth));
}

/** Moves one selection surface within a single group of NavItem rows. */
export function SidebarNavigation({ children, className }: { children: ReactNode; className?: string }) {
  const groupRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    const selection = selectionRef.current;
    if (!group || !selection) return;

    let current: HTMLButtonElement | null = null;
    const placeSelection = (allowSlide: boolean) => {
      const next = group.clientWidth > 0
        ? group.querySelector<HTMLButtonElement>('[data-nav-item][aria-current="page"]')
        : null;
      const previous = current;
      if (next !== previous) {
        if (previous) resize.unobserve(previous);
        if (next) resize.observe(next);
        current = next;
      }

      if (!next || next.offsetHeight <= 2) {
        group.removeAttribute("data-selection-positioned");
        return;
      }

      // Layout offsets share the scroller's content coordinates and exclude
      // the temporary transforms on sortable rows and their wrappers.
      let left = next.offsetLeft;
      let top = next.offsetTop;
      for (
        let parent = next.offsetParent;
        parent instanceof HTMLElement && parent !== group;
        parent = parent.offsetParent
      ) {
        left += parent.offsetLeft + parent.clientLeft;
        top += parent.offsetTop + parent.clientTop;
      }
      const transform = `translate(${left}px, ${top + 1}px)`;
      const width = `${next.offsetWidth}px`;
      const height = `${next.offsetHeight - 2}px`;
      if (
        transform === selection.style.transform && width === selection.style.width &&
        height === selection.style.height && group.hasAttribute("data-selection-positioned")
      ) return;

      const slide = allowSlide && previous !== next && Boolean(
        previous?.isConnected && group.hasAttribute("data-selection-positioned"),
      );
      selection.toggleAttribute("data-slide", slide);
      selection.style.transform = transform;
      selection.style.width = width;
      selection.style.height = height;
      group.setAttribute("data-selection-positioned", "");
    };

    const resize = new ResizeObserver(() => placeSelection(false));
    const changes = new MutationObserver(() => placeSelection(true));
    resize.observe(group);
    changes.observe(group, { subtree: true, childList: true, attributeFilter: ["aria-current"] });
    placeSelection(false);
    return () => {
      resize.disconnect();
      changes.disconnect();
    };
  }, []);

  return (
    <div ref={groupRef} data-sidebar-navigation="" className={className}>
      <span ref={selectionRef} className="active-bar" data-sidebar-selection="" aria-hidden="true" />
      {children}
    </div>
  );
}

export default function Sidebar({ children, footer, fill = false }: SidebarProps) {
  const { t } = useT();
  // All mounted sidebars (including hidden module tabs) share the same width.
  const width = useSyncExternalStore(subscribe, () => sharedWidth);
  const dragging = useRef(false);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    dragging.current = true;
  }, []);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragging.current) return;
      setSharedWidth(e.clientX, false);
    };
    const onMouseUp = () => {
      if (dragging.current) setSharedWidth(sharedWidth, true);
      dragging.current = false;
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  return (
    <aside
      className="flex-shrink-0 border-r border-strong/40 chrome-bg flex flex-col select-none relative group"
      style={{ width }}
    >
      <div
        className={`flex-1 min-h-0 py-3 px-2 ${
          fill ? "flex flex-col overflow-hidden" : "overflow-y-auto"
        }`}
      >
        {fill ? children : (
          <div className="flex min-h-full flex-col">
            {children}
            <div aria-hidden className="relative min-h-0 flex-1 overflow-hidden">
              <IslandHorizon className="absolute inset-x-0 bottom-0 max-h-full w-full opacity-40" />
            </div>
          </div>
        )}
      </div>
      {footer && (
        <div className="border-t border-strong/30 px-2 py-3">{footer}</div>
      )}
      <div
        {...resizeSeparator({
          label: t["collections.resizeSidebar"], value: width,
          min: MIN_WIDTH, max: MAX_WIDTH, step: 8, initial: DEFAULT_WIDTH,
          onChange: (next) => setSharedWidth(next, true),
        })}
        className="absolute inset-y-0 right-0 z-10 w-1.5 cursor-col-resize transition-colors hover:bg-accent/25 focus-visible:bg-accent/40 active:bg-accent/50"
        onMouseDown={onMouseDown}
      />
    </aside>
  );
}
