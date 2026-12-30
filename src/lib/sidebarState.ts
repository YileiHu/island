import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

const STORAGE_KEY = "ui_sidebar_collapsed";

function readInitial(): boolean {
  return localStorage.getItem(STORAGE_KEY) === "1";
}

let collapsed = readInitial();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setSidebarCollapsed(next: boolean) {
  if (next === collapsed) return;
  collapsed = next;
  localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
  emit();
}

export function toggleSidebarCollapsed() {
  setSidebarCollapsed(!collapsed);
}

export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(subscribe, () => collapsed, () => collapsed);
}

// A collection keeps the same row while its preview button becomes editable.
export function sidebarRow(button: HTMLElement | null): HTMLElement | null {
  return button?.closest<HTMLElement>("[data-nav-row]") ?? button;
}

/** Reveal only within this index. Return false while the grid still clips the row. */
export function revealSidebarRow(row: HTMLElement, scroller: HTMLElement, clipBottom = Infinity) {
  const margin = 8;
  const view = scroller.getBoundingClientRect();
  const box = row.getBoundingClientRect();
  const top = view.top + margin;
  const bottom = view.bottom - margin;
  const visibleBottom = Math.min(clipBottom, box.bottom);
  if (box.top < top) scroller.scrollBy({ top: box.top - top });
  else if (visibleBottom > bottom) scroller.scrollBy({ top: visibleBottom - bottom });
  return box.bottom <= clipBottom;
}

export type SidebarSectionId = "growth" | "library" | "notes";
type SidebarAction = "expand" | "collapse" | "resetWidth";
type SidebarListener = (action: SidebarAction, target?: SidebarSectionId) => void;
const actions = new Set<SidebarListener>();

export function changeSidebar(action: SidebarAction, target?: SidebarSectionId) {
  actions.forEach(handle => handle(action, target));
}

export function useSidebarAction(handle: SidebarListener, section?: SidebarSectionId) {
  const run = useEffectEvent(handle);
  useEffect(() => {
    const listener: SidebarListener = (action, target) => {
      if (!target || section === target) run(action, target);
    };
    actions.add(listener);
    return () => { actions.delete(listener); };
  }, [section]);
}
