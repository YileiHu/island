import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import Badge from "./Badge";
import Button from "./Button";
import SortableList, { type ExternalDrop } from "./SortableList";
import { useHorizontalWheel } from "../lib/useHorizontalWheel";

const PANE_LABEL_WIDTH = 44;

export interface TabStripItem {
  id: string;
  title: string;
  tooltip?: string;
  paneLabel?: string;
  pending?: boolean;
  icon: ReactNode;
}

interface Props {
  items: TabStripItem[];
  activeId: string | null;
  closeLabel: string;
  rightActions?: ReactNode;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  externalDrop?: ExternalDrop;
  onReorder: (id: string, toIndex: number) => void;
  onTabContextMenu?: (id: string, event: React.MouseEvent) => void;
}

/** One tab: selection, close, double-click / middle-click close, context menu and chrome styling. */
function TabContent({
  item,
  active,
  closeLabel,
  onSelect,
  onClose,
  onContextMenu,
}: {
  item: TabStripItem;
  active: boolean;
  closeLabel: string;
  onSelect: () => void;
  onClose: () => void;
  onContextMenu?: (event: React.MouseEvent) => void;
}) {
  return (
    <div
      style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
      data-tab-active={active}
      onContextMenu={onContextMenu}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onAuxClick={(e) => {
        if (e.button === 1) onClose();
      }}
      data-tooltip={item.tooltip ?? item.title}
      className={`group relative flex h-9 w-full select-none items-center whitespace-nowrap rounded-t-control border border-b-0 pr-1 text-control transition-colors ${
        active
          ? "border-[color:var(--stroke-default)] bg-[var(--chrome-flat)] text-primary font-semibold"
          : "border-transparent text-tertiary hover:bg-tint/[0.05] hover:text-primary"
      }`}
    >
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={onSelect}
        className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-t-control pl-3 pr-1 focus-visible:outline-offset-[-2px]"
      >
        <span className={`relative shrink-0 ${active ? "text-[var(--accent-text)]" : ""}`}>
          {item.icon}
          {item.pending && <span aria-hidden className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-accent ring-1 ring-surface" />}
        </span>
        <span className="min-w-0 flex-1 truncate text-left">{item.title}</span>
        {item.paneLabel && <Badge className="shrink-0 font-medium">{item.paneLabel}</Badge>}
      </button>
      <Button
        variant="ghost"
        size="icon-xs"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        onDoubleClick={(e) => e.stopPropagation()}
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
  onSelect,
  onClose,
  onReorder,
  externalDrop,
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
  // Share the available rail after reserving the two pane badges. The rest
  // of the tabs should only start scrolling once their titles hit the minimum.
  const activeIndex = items.findIndex(item => item.id === activeId);
  const paneSlots: number[] = [];
  items.forEach((item, index) => { if (item.paneLabel) paneSlots.push(index); });
  const titleWidth = `(100cqw + 2px - ${paneSlots.length * PANE_LABEL_WIDTH}px) / ${Math.max(1, items.length)} - 2px`;

  const updateOverflow = () => {
    const el = scrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setOverflow((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  };

  // Changing the other split slot can shift this tab without changing the
  // number of badges. Title edits and save indicators never change geometry.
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
  }, [activeIndex, items.length, paneSlots[0], paneSlots[1]]);

  return (
    <div className="flex h-full min-w-0 flex-1 items-stretch">
      <div className="relative isolate flex-1 min-w-0 flex">
        <div
          ref={setScrollEl}
          onScroll={updateOverflow}
          className="flex flex-1 items-end overflow-x-auto px-2 scroll-px-5 scrollbar-none [container-type:inline-size]"
        >
          {items.length > 0 && <SortableList
            externalDrop={externalDrop}
            direction="horizontal"
            interactiveChildren
            overlayClassName="flex items-center gap-2 pl-3 pr-2 h-8 text-control whitespace-nowrap"
            dropAnimation={false}
            className="items-end gap-0.5"
            items={items}
            itemId={(item) => item.id}
            onReorder={(from, to) => onReorder(items[from].id, to)}
            renderItem={(item) => (
              <div className="motion-fade"
                style={{ width: `calc(clamp(120px, ${titleWidth}, 200px) + ${item.paneLabel ? PANE_LABEL_WIDTH : 0}px)` }}>
                <TabContent
                  item={item}
                  active={item.id === activeId}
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
              </div>
            )}
            renderOverlay={(item) => <TabOverlayContent item={item} />}
          />}
        </div>
        {overflow.left && <div className="tab-fade-left" />}
        {overflow.right && <div className="tab-fade-right" />}
      </div>
      {/* The plate starts at the scroll edge. Its first 40px stay draggable. */}
      {rightActions && (
        <div data-title-actions="" className="relative isolate flex shrink-0 pl-10">
          <div
            className="flex items-center gap-2 pr-1.5"
            style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
          >
            {rightActions}
          </div>
        </div>
      )}
    </div>
  );
}
