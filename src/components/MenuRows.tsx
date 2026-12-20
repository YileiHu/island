import { useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronRight } from "lucide-react";
import { DropdownMenuItem, navigateMenu } from "./DropdownMenu";

export interface MenuItem {
  label: string;
  commandId?: string;
  shortcut?: string;
  icon?: ReactNode;
  onClick?: () => void;
  children?: MenuItem[];
  checked?: boolean;
  danger?: boolean;
  separator?: boolean;
  // Non-interactive caption line, e.g. which cell the actions below apply to
  header?: boolean;
}

function MenuContent({ item, items }: { item: MenuItem; items: MenuItem[] }) {
  return (
    <>
      {items.some((entry) => entry.icon) && (
        <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">{item.icon}</span>
      )}
      <span className="min-w-0 flex-1 break-words text-left">{item.label}</span>
      {item.shortcut && <kbd className="ml-4 shrink-0 font-sans text-caption tabular-nums text-tertiary">{item.shortcut}</kbd>}
      {item.checked && <span className="text-[var(--accent-text)] text-caption">✓</span>}
      {item.children && <ChevronRight size={12} className="shrink-0 text-muted" />}
    </>
  );
}

export const MARGIN = 8;
const SUBMENU_GAP = 4;

export interface Placement {
  left: number;
  top: number;
  maxHeight?: number;
  maxWidth?: number;
  flipY: boolean;
}

// Place a submenu beside its row, flipping to the left and scrolling when the
// viewport is too short to show it whole.
function placeBeside(anchor: { left: number; top: number; right: number }, width: number, height: number): Placement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = anchor.right + SUBMENU_GAP;
  if (left + width > vw - MARGIN) {
    const flipped = anchor.left - width - SUBMENU_GAP;
    left = flipped >= MARGIN ? flipped : Math.max(MARGIN, vw - width - MARGIN);
  }
  let top = Math.max(MARGIN, anchor.top);
  let maxHeight: number | undefined;

  if (top + height > vh - MARGIN) {
    if (height <= vh - MARGIN * 2) {
      top = vh - MARGIN - height;
    } else {
      top = MARGIN;
      maxHeight = Math.max(0, vh - MARGIN * 2);
    }
  }
  return { left, top, maxHeight, maxWidth: vw - MARGIN * 2, flipY: false };
}

export function scrollStyle(placement: Placement): CSSProperties {
  return {
    maxHeight: placement.maxHeight,
    maxWidth: placement.maxWidth,
    overflowY: placement.maxHeight !== undefined ? "auto" : undefined,
    overscrollBehavior: "contain",
  };
}

export function keepMenuItemFromTakingFocus(event: MouseEvent) {
  if (event.button === 0 && event.target instanceof Element && event.target.closest("button")) {
    event.preventDefault();
  }
}


interface MenuRowsProps {
  items: MenuItem[];
  onClose: () => void;
  preserveFocus?: boolean;
  selectable?: boolean;
  exiting?: boolean;
}

export function MenuRows({ exiting, items, onClose, preserveFocus = false, selectable = false }: MenuRowsProps) {
  const list = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [submenu, setSubmenu] = useState<{ index: number; row: HTMLElement; anchor: DOMRect; keyboard: boolean } | null>(null);

  const cancel = () => clearTimeout(timer.current);
  const close = () => {
    cancel();
    setSubmenu(null);
  };
  const scheduleClose = () => {
    cancel();
    timer.current = setTimeout(close, 150);
  };
  const show = (index: number, row: HTMLElement, keyboard = false) => {
    cancel();
    if (!items[index]?.children?.length) return close();
    setSubmenu({ index, row, anchor: row.getBoundingClientRect(), keyboard });
  };

  useLayoutEffect(() => {
    const menu = list.current?.closest<HTMLElement>("[data-menu-root]");
    menu?.addEventListener("scroll", close);
    return () => {
      cancel();
      menu?.removeEventListener("scroll", close);
    };
  }, []);

  const children = submenu && items[submenu.index]?.children;
  return (
    <div ref={list}>
      {items.map((item, i) => {
        if (item.separator) {
          return <div key={i} className="my-1 h-px bg-strong" role="separator" />;
        }
        if (item.header) {
          return (
            <div key={i} className="px-2 py-1 text-caption text-muted select-none" role="presentation">
              {item.label}
            </div>
          );
        }
        return (
          <div
            key={i}
            onMouseEnter={(e) => {
              cancel();
              const row = e.currentTarget;
              // Allow diagonal travel across neighbouring rows into the open panel.
              if (!submenu) show(i, row);
              else if (submenu.index !== i) timer.current = setTimeout(() => show(i, row), 150);
            }}
            onMouseLeave={scheduleClose}
            onKeyDown={event => {
              if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) close();
              if (event.key !== "ArrowRight" || !item.children) return;
              event.preventDefault();
              show(i, event.currentTarget, true);
            }}
          >
            <DropdownMenuItem
              onClick={event => {
                item.onClick?.();
                if (item.children) show(i, event.currentTarget.parentElement!, event.detail === 0);
                else onClose();
              }}
              active={selectable && item.checked}
              danger={item.danger}
            >
              <MenuContent item={item} items={items} />
            </DropdownMenuItem>
          </div>
        );
      })}
      {!exiting && submenu && children && (
        <Submenu
          key={submenu.index}
          items={children}
          anchor={submenu.anchor}
          keyboard={submenu.keyboard}
          selectable={selectable}
          onBack={() => {
            submenu.row.querySelector("button")?.focus();
            close();
          }}
          preserveFocus={preserveFocus}
          onSelect={child => {
            child.onClick?.();
            onClose();
          }}
          onMouseEnter={cancel}
          onMouseLeave={scheduleClose}
        />
      )}
    </div>
  );
}

interface SubmenuProps {
  items: MenuItem[];
  anchor: DOMRect;
  keyboard: boolean;
  selectable: boolean;
  onBack: () => void;
  preserveFocus: boolean;
  onSelect: (item: MenuItem) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

// Rendered in a portal: the parent menu can scroll (`overflow-y: auto`), which
// would otherwise clip a submenu that hangs off its edge.
function Submenu({ items, anchor, keyboard, selectable, onBack, preserveFocus, onSelect, onMouseEnter, onMouseLeave }: SubmenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<CSSProperties>({});
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const room = Math.max(anchor.left, window.innerWidth - anchor.right) - MARGIN - SUBMENU_GAP;
    const previousHeight = el.style.maxHeight;
    el.style.maxHeight = "none";
    el.style.maxWidth = Math.min(window.innerWidth - MARGIN * 2, Math.max(200, room)) + "px";
    const next = placeBeside(anchor, el.offsetWidth, el.offsetHeight);
    el.style.maxHeight = previousHeight;
    setPlacement({ left: next.left, top: next.top, ...scrollStyle(next), maxWidth: el.style.maxWidth });
    setReady(true);
  }, [anchor]);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!ready || !el) return;
    const selected = el.querySelector<HTMLButtonElement>("button[data-active]");
    if (selected) el.scrollTop = selected.offsetTop - (el.clientHeight - selected.offsetHeight) / 2;
    if (keyboard) (selected ?? el.querySelector("button") ?? el).focus({ preventScroll: true });
  }, [keyboard, ready]);

  return createPortal(
    <div
      ref={menuRef}
      tabIndex={-1}
      data-menu-root=""
      data-glass-surface
      className="fixed z-context bg-elevated border border-strong rounded-control shadow-popover p-1 min-w-[160px] motion-fade"
      style={{ ...placement, visibility: ready ? "visible" : "hidden" }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          onBack();
        } else navigateMenu(event);
      }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={preserveFocus ? keepMenuItemFromTakingFocus : undefined}
    >
      {items.map((child, i) => (
        <div key={i}>
          {child.separator ? (
            <div className="my-1 h-px bg-strong" role="separator" />
          ) : child.header ? (
            <div className="px-2 py-1 text-caption text-muted select-none" role="presentation">
              {child.label}
            </div>
          ) : (
            <DropdownMenuItem onClick={() => onSelect(child)} active={selectable && child.checked} danger={child.danger}>
              <MenuContent item={child} items={items} />
            </DropdownMenuItem>
          )}
        </div>
      ))}
    </div>,
    document.body,
  );
}
