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


type SidebarAction = "expand" | "collapse" | "expandLibraries" | "collapseLibraries" | "resetWidth";
const actions = new Set<(action: SidebarAction) => void>();

export function changeSidebar(action: SidebarAction) {
  actions.forEach(handle => handle(action));
}

export function useSidebarAction(handle: (action: SidebarAction) => void) {
  const run = useEffectEvent(handle);
  useEffect(() => {
    const listener = (action: SidebarAction) => run(action);
    actions.add(listener);
    return () => { actions.delete(listener); };
  }, []);
}
