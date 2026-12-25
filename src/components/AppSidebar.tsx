import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { ChevronsDownUp, ChevronsUpDown, RotateCcw, PanelLeftClose, Settings } from "lucide-react";
import { useT } from "../i18n";
import { useContextMenu } from "../lib/useContextMenu";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import { makeSystemTab } from "../lib/workspace/types";
import { menuGroups } from "../lib/menuGroups";
import { changeSidebar, setSidebarCollapsed, sidebarRow } from "../lib/sidebarState";
import type { ModuleId } from "../lib/workspace/types";
import CollapsibleSidebar from "./CollapsibleSidebar";
import IslandHorizon from "./IslandHorizon";
import GrowthSidebar from "./growth/GrowthSidebar";
import LibrarySidebar from "./library/LibrarySidebar";

const HEADING_HEIGHT = 28;
const SCROLL_MARGIN = 8;

// scrollIntoView({ block: "nearest" }) treats a row peeking out under the
// sticky heading or at the scrollport edge as visible. Keep the whole row in
// the safe area below the heading instead.
function revealRow(row: HTMLElement | null, scroller: HTMLElement) {
  if (!row) return;
  const view = scroller.getBoundingClientRect();
  const heading = row.closest("h2");
  if (heading) {
    const box = row.getBoundingClientRect();
    if (box.top >= view.top && box.bottom <= view.bottom) return;
    const nav = heading.closest("nav");
    if (nav) scroller.scrollBy({ top: nav.getBoundingClientRect().top - view.top - SCROLL_MARGIN });
    return;
  }
  const box = row.getBoundingClientRect();
  const topLimit = view.top + HEADING_HEIGHT + SCROLL_MARGIN;
  const bottomLimit = view.bottom - SCROLL_MARGIN;
  if (box.top < topLimit) scroller.scrollBy({ top: box.top - topLimit });
  else if (box.bottom > bottomLimit) scroller.scrollBy({ top: box.bottom - bottomLimit });
}

function navigateTree(event: KeyboardEvent<HTMLDivElement>, scroller: HTMLElement | null) {
  if ((event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) &&
      event.target instanceof HTMLElement && event.target.matches("h2 button, [data-nav-item]") && event.currentTarget.contains(event.target)) {
    event.preventDefault();
    event.stopPropagation();
    event.target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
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
  if (scroller) revealRow(next ?? null, scroller);
}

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
  useLayoutEffect(() => {
    const root = tree.current;
    if (!root) return;
    let previous: HTMLElement | null = null;
    const reveal = () => {
      const current = root.querySelector<HTMLElement>('[aria-current="page"]:not([inert] *)');
      const row = sidebarRow(current);
      if (current && row !== previous && scroll.current) revealRow(row, scroll.current);
      previous = row;
    };
    const observer = new MutationObserver(reveal);
    observer.observe(root, { subtree: true, childList: true, attributeFilter: ["aria-current", "inert"] });
    reveal();
    return () => observer.disconnect();
  }, []);
  return (
    <CollapsibleSidebar>
      {header}
      <div ref={scroll} className="mt-3 min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <div ref={tree} data-sidebar-tree="" className="flex min-h-full flex-col" onKeyDown={event => navigateTree(event, scroll.current)}>
          <GrowthSidebar active={section === "growth"} />
          <LibrarySidebar active={section === "library"} />
          <div aria-hidden onContextMenu={event => onContextMenu(event, background)} className="relative min-h-0 flex-1 overflow-hidden">
            <IslandHorizon className="absolute inset-x-0 bottom-0 max-h-full w-full opacity-40" />
          </div>
        </div>
      </div>
    </CollapsibleSidebar>
  );
}
