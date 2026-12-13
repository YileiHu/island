import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import Button from "./Button";
import SortableList from "./SortableList";
import { useHorizontalWheel } from "../lib/useHorizontalWheel";

export interface TabStripItem {
  id: string;
  title: string;
  tooltip?: string;
  paneLabel?: string;
  icon: ReactNode;
}

interface Props {
  items: TabStripItem[];
  activeId: string | null;
  closeLabel: string;
  rightActions?: ReactNode;
  variant?: "default" | "chrome";
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onReorder: (id: string, toIndex: number) => void;
  onTabContextMenu?: (id: string, event: React.MouseEvent) => void;
}

/** One tab: selection, close, middle-click close, context menu and chrome styling. */
function TabContent({
  item,
  active,
  chrome,
  closeLabel,
  onSelect,
  onClose,
  onContextMenu,
}: {
  item: TabStripItem;
  active: boolean;
  chrome: boolean;
  closeLabel: string;
  onSelect: () => void;
  onClose: () => void;
  onContextMenu?: (event: React.MouseEvent) => void;
}) {
  return (
    <div
      style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
      data-tab-active={active ? "true" : undefined}
      data-active={active ? "true" : undefined}
      onContextMenu={onContextMenu}
      onAuxClick={(e) => {
        if (e.button === 1) onClose();
      }}
      title={item.tooltip ?? item.title}
      className={`group relative flex items-center pr-1 cursor-pointer select-none whitespace-nowrap flex-shrink-0 rounded-pill border transition-colors ${
        chrome ? "h-8 text-control" : "h-7 text-caption"
      } ${
        active
          ? "theme-active theme-hover theme-hover-accent border-transparent font-semibold"
          : "theme-hover border-transparent text-tertiary hover:text-primary hover:bg-tint/[0.05]"
      }`}
    >
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={onSelect}
        className="flex h-full items-center gap-2 rounded-pill pl-3 pr-1 focus-visible:outline-offset-[-2px]"
      >
        {item.icon}
        {/* Reserve the selected weight to keep neighbours still on activation. */}
        <span className="grid max-w-[160px]">
          <span aria-hidden className="invisible col-start-1 row-start-1 min-w-0 truncate font-semibold">
            {item.title}
          </span>
          <span className="col-start-1 row-start-1 min-w-0 truncate">{item.title}</span>
        </span>
        {item.paneLabel && <span className="text-caption font-medium">{item.paneLabel}</span>}
      </button>
      <Button
        variant="ghost"
        size="icon-xs"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        title={closeLabel}
        aria-label={`${closeLabel} ${item.title}`}
        className="tab-close"
      >
        <X size={11} />
      </Button>
    </div>
  );
}

function TabOverlayContent({ item }: { item: TabStripItem }) {
  return (
    <>
      {item.icon}
      <span className="max-w-[160px] truncate">{item.title}</span>
      {item.paneLabel && <span className="text-caption font-medium">{item.paneLabel}</span>}
      <X size={11} className="ml-1 text-muted" />
    </>
  );
}

export default function TabStrip({
  items,
  activeId,
  closeLabel,
  rightActions,
  variant = "default",
  onSelect,
  onClose,
  onReorder,
  onTabContextMenu,
}: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const wheelRef = useHorizontalWheel<HTMLDivElement>();
  const setScrollEl = useCallback(
    (el: HTMLDivElement | null) => {
      scrollRef.current = el;
      wheelRef(el);
    },
    [wheelRef],
  );
  // Which edges are clipped, for the fade hints
  const [overflow, setOverflow] = useState({ left: false, right: false });

  const updateOverflow = () => {
    const el = scrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setOverflow((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };

  // Keep the selected tab in view when the window narrows or tabs reorder.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const reveal = () => {
      el.querySelector<HTMLElement>('[data-tab-active="true"]')
        ?.scrollIntoView({ inline: "nearest", block: "nearest" });
      updateOverflow();
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeId, items]);

  return (
    <div
      className={
        variant === "chrome"
          ? "h-full flex-1 min-w-0 flex items-stretch"
          : "h-9 flex-shrink-0 flex items-stretch border-b border-line/50 bg-surface"
      }
    >
      <div className="relative flex-1 min-w-0 flex">
        <div
          ref={setScrollEl}
          onScroll={updateOverflow}
          className="flex-1 flex items-center px-2 scroll-px-5 overflow-x-auto scrollbar-none"
        >
          <SortableList
            direction="horizontal"
            interactiveChildren
            overlayShape="pill"
            overlayClassName="flex items-center gap-2 pl-3 pr-2 h-8 text-control whitespace-nowrap"
            dropAnimation={false}
            className="items-center gap-1"
            items={items}
            itemId={(item) => item.id}
            onReorder={(from, to) => onReorder(items[from].id, to)}
            renderItem={(item) => (
              <TabContent
                item={item}
                active={item.id === activeId}
                chrome={variant === "chrome"}
                closeLabel={closeLabel}
                onSelect={() => onSelect(item.id)}
                onClose={() => onClose(item.id)}
                onContextMenu={
                  onTabContextMenu
                    ? (event) => {
                        event.preventDefault();
                        onTabContextMenu(item.id, event);
                      }
                    : undefined
                }
              />
            )}
            renderOverlay={(item) => <TabOverlayContent item={item} />}
          />
        </div>
        {overflow.left && <div className="tab-fade-left" />}
        {overflow.right && <div className="tab-fade-right" />}
      </div>
      {/* Right-side actions: always visible, even with no open tabs */}
      {rightActions && (
        <div
          className="ml-6 flex items-center flex-shrink-0 pr-1.5"
          style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
        >
          {rightActions}
        </div>
      )}
    </div>
  );
}
