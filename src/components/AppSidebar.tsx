import { memo, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { ChevronsDownUp, ChevronsUpDown, RotateCcw, PanelLeftClose, Settings } from "lucide-react";
import { useT } from "../i18n";
import { useContextMenu } from "../lib/useContextMenu";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import { makeSystemTab } from "../lib/workspace/types";
import { menuGroups } from "../lib/menuGroups";
import { changeSidebar, revealSidebarRow, setSidebarCollapsed, sidebarRow, useSidebarCollapsed } from "../lib/sidebarState";
import type { ModuleId } from "../lib/workspace/types";
import CollapsibleSidebar from "./CollapsibleSidebar";
import { CompassRose } from "./IslandBrand";
import IslandHorizon from "./IslandHorizon";
import desk from "./Desk.module.css";
import styles from "./Sidebar.module.css";
import GrowthSidebar from "./growth/GrowthSidebar";
import LibrarySidebar from "./library/LibrarySidebar";

function navigateTree(event: KeyboardEvent<HTMLDivElement>, scroller: HTMLElement | null) {
  if ((event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) &&
      event.target instanceof HTMLElement && event.target.matches("h2 button, [data-nav-item]") && event.currentTarget.contains(event.target)) {
    event.preventDefault();
    event.stopPropagation();
    event.target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
  if (!["Home", "End", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
  const tree = event.currentTarget;
  const button = event.target;
  if (!(button instanceof HTMLButtonElement) || !tree.contains(button)) return;
  const rows = Array.from(tree.querySelectorAll<HTMLButtonElement>("h2 button, [data-nav-item]"))
    .filter(row => !row.closest("[inert]") && !row.disabled);
  const index = rows.indexOf(button);
  if (index < 0) return;
  const section = button.closest("nav")?.querySelector<HTMLButtonElement>("h2 button");
  const branch = button.closest("[data-nav-branch]");
  const parent = branch?.querySelector<HTMLButtonElement>("[data-nav-item]");
  const toggle = button === section ? section : button === parent
    ? branch?.querySelector<HTMLButtonElement>("button[aria-expanded]") : null;
  let next: HTMLButtonElement | undefined | null;
  switch (event.key) {
    case "Home": next = rows[0]; break;
    case "End": next = rows[rows.length - 1]; break;
    case "ArrowUp": next = rows[index - 1]; break;
    case "ArrowDown": next = rows[index + 1]; break;
    case "ArrowLeft":
      if (toggle?.getAttribute("aria-expanded") === "true") toggle.click();
      else next = parent && parent !== button ? parent : section;
      break;
    case "ArrowRight":
      if (toggle?.getAttribute("aria-expanded") === "false") toggle.click();
      else if (toggle && rows[index + 1] && (branch ?? button.closest("nav"))?.contains(rows[index + 1])) next = rows[index + 1];
      break;
    default: return;
  }
  event.preventDefault();
  event.stopPropagation();
  next?.focus({ preventScroll: true });
  if (next && scroller) revealSidebarRow(next, scroller);
}

const SidebarPages = memo(function SidebarPages({ section }: { section: ModuleId | null }) {
  return <>
    <GrowthSidebar active={section === "growth"} />
    <LibrarySidebar active={section === "library"} />
    <div aria-hidden className={`${styles.chart} pointer-events-none relative`}>
      <CompassRose className={styles.rose} />
      <IslandHorizon className={styles.panorama} />
    </div>
  </>;
});

export default function AppSidebar({ header, section }: { header: ReactNode; section: ModuleId | null }) {
  const { t } = useT();
  const { openDoc } = useWorkspace();
  const { onContextMenu } = useContextMenu();
  const background = menuGroups([
    { label: t["collections.expandAll"], icon: <ChevronsUpDown size={14} />, onClick: () => changeSidebar("expand") },
    { label: t["collections.collapseAll"], icon: <ChevronsDownUp size={14} />, onClick: () => changeSidebar("collapse") },
  ], [
    { label: t["sidebar.resetWidth"], icon: <RotateCcw size={14} />, onClick: () => changeSidebar("resetWidth") },
    { label: t["collections.collapseSidebar"], icon: <PanelLeftClose size={14} />, onClick: () => setSidebarCollapsed(true) },
  ], [{ label: t["nav.settings"], icon: <Settings size={14} />, onClick: () => openDoc(makeSystemTab("settings")) }]);
  const tree = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const collapsed = useSidebarCollapsed();
  useLayoutEffect(() => {
    const root = tree.current;
    const scroller = scroll.current;
    if (!root || !scroller || collapsed) return;
    let row: HTMLElement | null = null;
    let containers: HTMLElement[] = [];
    // ResizeObserver runs after layout. While a grid is opening, follow its
    // visible edge only as far as the selected row, then release scrolling.
    const resize = new ResizeObserver(() => {
      if (!row) return;
      const edge = Math.min(...containers.map(node => node.getBoundingClientRect().bottom));
      if (revealSidebarRow(row, scroller, edge)) resize.disconnect();
    });
    const stop = () => resize.disconnect();
    const follow = () => {
      const current = root.querySelector<HTMLElement>('[aria-current="page"]:not([inert] *)');
      const next = sidebarRow(current);
      if (row === next) return;
      stop();
      row = next;
      if (!row) return;
      containers = [row.closest("nav"), row.closest("[data-nav-branch]")]
        .filter((node): node is HTMLElement => node instanceof HTMLElement);
      for (const node of containers) resize.observe(node);
    };
    const observer = new MutationObserver(follow);
    observer.observe(root, { subtree: true, childList: true, attributeFilter: ["aria-current", "inert"] });
    scroller.addEventListener("wheel", stop, { passive: true });
    scroller.addEventListener("pointerdown", stop);
    scroller.addEventListener("keydown", stop);
    follow();
    return () => {
      stop();
      observer.disconnect();
      scroller.removeEventListener("wheel", stop);
      scroller.removeEventListener("pointerdown", stop);
      scroller.removeEventListener("keydown", stop);
    };
  }, [collapsed]);
  return (
    <CollapsibleSidebar>
      {header}
      <div ref={scroll} className="min-h-0 flex-1 overflow-y-auto scrollbar-none px-2 py-3 [contain:strict] [overflow-anchor:none]"
        onContextMenu={event => {
          if (event.target === event.currentTarget || event.target === tree.current) onContextMenu(event, background);
        }}>
        <div ref={tree} data-sidebar-tree="" className={`${desk.stock} ${styles.index} relative`} onKeyDown={event => navigateTree(event, scroll.current)}>
          <SidebarPages section={section} />
        </div>
      </div>
    </CollapsibleSidebar>
  );
}
