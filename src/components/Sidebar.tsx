import { useContextMenu } from "../lib/useContextMenu";
import { useSidebarAction } from "../lib/sidebarState";
import type { MenuItem } from "./ContextMenu";
import { menuGroups } from "../lib/menuGroups";
import { useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { ChevronRight } from "lucide-react";
import Button from "./Button";
import SectionAddButton, { type SectionAddAction } from "./SectionAddButton";
import ResizeHandle from "./ResizeHandle";
import Collapse from "./Collapse";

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

type HeadingProps = { menu?: MenuItem[]; label: string; current?: string } & (
  | { expanded: boolean; onToggle: () => void; add?: never }
  | { expanded?: never; onToggle?: never; add?: SectionAddAction }
);

export function SidebarSectionHeading({ menu, label, current, expanded, onToggle, add }: HeadingProps) {
  const { onContextMenu } = useContextMenu();
  const title = (
    <span className={`min-w-0 flex-1 truncate text-left font-medium ${onToggle ? "text-control text-secondary" : "text-caption text-tertiary"}`} data-tooltip={label}>
      {label}
    </span>
  );
  return (
    <h2 className="flex h-7 min-w-0 shrink-0 items-center">
      {onToggle ? (
        <Button
          variant="ghost"
          size="xs"
          className="data-[menu-open]:bg-[var(--sidebar-item-hover)] h-full w-full !gap-0 !border-0 !py-0 !pl-0 !pr-2"
          active={!!current && !expanded}
          aria-current={current && !expanded ? "page" : undefined}
          aria-expanded={expanded}
          onContextMenu={menu?.length ? event => onContextMenu(event, menu) : undefined}
          onClick={onToggle}
        >
          <span className="grid size-6 shrink-0 place-items-center">
            <ChevronRight
              size={14}
              className={`transition-transform duration-fast ease-out motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`}
            />
          </span>
          {title}
          {!expanded && current && (
            <span className="max-w-[55%] truncate text-caption font-normal text-[var(--accent-text)]" data-tooltip={current}>{current}</span>
          )}
        </Button>
      ) : (
        <span className="flex w-full min-w-0 items-center gap-1 pl-3 pr-1.5">
          {title}
          {add && <SectionAddButton {...add} />}
        </span>
      )}
    </h2>
  );
}

export function SidebarSection({ section, label, current, children, menu = [] }: {
  menu?: MenuItem[];
  section: "growth" | "library";
  label: string;
  current?: string;
  children: ReactNode;
}) {
  const key = "ui_sidebar_collapsed_" + section;
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(key) === "1");
  const { t } = useT();
  const collapse = (next: boolean) => {
    localStorage.setItem(key, next ? "1" : "0");
    setCollapsed(next);
  };
  useSidebarAction(action => {
    if (action === "expand" || action === "collapse") collapse(action === "collapse");
    if (section === "library" && action === "expandLibraries") collapse(false);
  });
  return (
    <nav
      aria-label={label}
      className="shrink-0 [&+nav]:mt-3"
    >
      <div className="sticky top-0 z-10 rounded-control bg-[var(--sidebar-bg-top)]">
        <SidebarSectionHeading
          current={current}
          label={label}
          expanded={!collapsed}
          menu={section === "growth" ? menuGroups(menu, [{
            label: t[collapsed ? "sidebar.expandGrowth" : "sidebar.collapseGrowth"],
            icon: <ChevronRight size={14} className={collapsed ? "" : "rotate-90"} />,
            onClick: () => collapse(!collapsed),
          }]) : menu}
          onToggle={() => collapse(!collapsed)}
        />
      </div>
      <Collapse open={!collapsed} className="min-h-0" innerClassName="flex min-h-0 flex-col overflow-clip">
        {children}
      </Collapse>
    </nav>
  );
}

/** Wraps one group of NavItem rows; active rows paint their own highlight. */
export function SidebarNavigation({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div data-sidebar-navigation="" className={className}>
      {children}
    </div>
  );
}

export default function Sidebar({ children }: { children: ReactNode }) {
  const { t } = useT();
  const [width, setWidth] = useState(readStoredWidth);
  useSidebarAction(action => {
    if (action === "resetWidth") {
      localStorage.removeItem(STORAGE_KEY);
      setWidth(DEFAULT_WIDTH);
    }
  });
  return (
    <aside
      className="flex-shrink-0 chrome-bg flex flex-col select-none relative group"
      style={{ width }}
    >
      {children}
      <ResizeHandle
        unit="px"
        label={t["collections.resizeSidebar"]}
        value={width}
        min={MIN_WIDTH}
        max={MAX_WIDTH}
        step={8}
        initial={DEFAULT_WIDTH}
        onPreview={setWidth}
        onChange={(next) => {
          const value = clampWidth(next);
          setWidth(value);
          localStorage.setItem(STORAGE_KEY, String(value));
        }}
      />
    </aside>
  );
}
