import { useLayoutEffect, useState, useRef, type ReactNode } from "react";
import { useT } from "../i18n";
import { ChevronRight } from "lucide-react";
import Button from "./Button";
import SectionAddButton, { type SectionAddAction } from "./SectionAddButton";
import ResizeHandle from "./ResizeHandle";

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

type HeadingProps = { label: string } & (
  | { expanded: boolean; onToggle: () => void; add?: never }
  | { expanded?: never; onToggle?: never; add?: SectionAddAction }
);

export function SidebarSectionHeading({ label, expanded, onToggle, add }: HeadingProps) {
  const title = (
    <span className="min-w-0 flex-1 truncate text-left text-caption font-medium text-tertiary" data-tooltip={label}>
      {label}
    </span>
  );
  return (
    <h2 className="flex h-7 min-w-0 shrink-0 items-center">
      {onToggle ? (
        <Button
          variant="ghost"
          size="xs"
          className="h-full w-full !border-0 !py-0 !pr-1.5"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          {title}
          <span className="grid size-6 shrink-0 place-items-center">
            <ChevronRight
              size={14}
              className={`transition-transform duration-200 ease-out motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`}
            />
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

export function SidebarSection({ section, label, children }: {
  section: "growth" | "library";
  label: string;
  children: ReactNode;
}) {
  const key = "ui_sidebar_collapsed_" + section;
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(key) === "1");
  return (
    <nav
      aria-label={label}
      className={section === "growth" ? "mb-3 flex shrink-0 flex-col" : "flex min-h-7 flex-col"}
    >
      <SidebarSectionHeading
        label={label}
        expanded={!collapsed}
        onToggle={() => {
          localStorage.setItem(key, collapsed ? "0" : "1");
          setCollapsed(!collapsed);
        }}
      />
      <div
        inert={collapsed}
        className="grid min-h-0 grid-cols-1 transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none"
        style={{ gridTemplateRows: collapsed ? "0fr" : "1fr" }}
      >
        <div className="flex min-h-0 flex-col overflow-clip">{children}</div>
      </div>
    </nav>
  );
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

export default function Sidebar({ children }: { children: ReactNode }) {
  const { t } = useT();
  const [width, setWidth] = useState(readStoredWidth);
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
