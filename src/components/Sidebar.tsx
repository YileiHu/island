import { useContextMenu } from "../lib/useContextMenu";
import { useSidebarAction, type SidebarSectionId } from "../lib/sidebarState";
import type { MenuItem } from "./ContextMenu";
import { menuGroups } from "../lib/menuGroups";
import { useState, type ReactNode } from "react";
import { useT } from "../i18n";
import { ChevronRight } from "lucide-react";
import Button from "./Button";
import SectionAddButton, { type SectionAddAction } from "./SectionAddButton";
import ResizeHandle from "./ResizeHandle";
import Collapse from "./Collapse";
import DiamondRule from "./DiamondRule";
import desk from "./Desk.module.css";
import styles from "./Sidebar.module.css";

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
  const showCurrent = !!current && !expanded;
  const typography = onToggle
    ? "font-medium tracking-[.06em]"
    : "flex-1 font-semibold text-tertiary tracking-[.05em] [font-family:var(--font-display)]";
  const title = (
    <span className={`min-w-0 truncate text-left text-caption ${typography}`} data-tooltip={label}>
      {label}
    </span>
  );
  return (
    <h2 className={`flex h-7 min-w-0 shrink-0 items-center ${onToggle ? styles.heading : ""}`}>
      {onToggle ? (
        <Button
          variant="plain"
          size="xs"
          className="relative h-full w-full !justify-start !gap-0 !py-0 !pl-0 !pr-3"
          aria-current={showCurrent ? "page" : undefined}
          aria-expanded={expanded}
          onContextMenu={menu?.length ? event => onContextMenu(event, menu) : undefined}
          onClick={onToggle}
        >
          <span className={`${styles.tab} relative flex min-w-0 items-center self-stretch`}>
            <span className="grid size-6 shrink-0 place-items-center">
              <ChevronRight size={12} />
            </span>
            {title}
          </span>
          <span className="relative ml-2 flex min-w-0 flex-1 items-center">
            <span className={`flex min-w-0 flex-1 transition-opacity duration-fast ${showCurrent ? "opacity-0" : ""}`}>
              <DiamondRule mirror />
            </span>
            {current && (
              <span aria-hidden={expanded} data-tooltip={current}
                className={`absolute inset-x-0 truncate text-right text-[var(--accent-text)] transition-opacity duration-fast ${expanded ? "pointer-events-none opacity-0" : ""}`}>
                {current}
              </span>
            )}
          </span>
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
  section: SidebarSectionId;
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
  useSidebarAction((action, target) => {
    // A section menu folds its branches, leaving the library names visible.
    if (action === "expand") collapse(false);
    if (action === "collapse" && !target) collapse(true);
  }, section);
  return (
    <nav aria-label={label} className={`${styles.leaf} relative isolate`}>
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
      <Collapse open={!collapsed} className={`${styles.pleat} min-h-0 !ease-in-out`} innerClassName="overflow-clip">
        <div className="px-1 pb-1">{children}</div>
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
      className={`${desk.materials} flex-shrink-0 chrome-bg flex flex-col select-none relative group`}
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
