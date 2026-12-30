import { useLayoutEffect, useEffect, useRef, useState, type ReactNode, type RefObject, type KeyboardEvent as ReactKeyboardEvent, type CSSProperties } from "react";
import { Check, ChevronRight } from "lucide-react";
import { createPortal } from "react-dom";
import { useAnimatedMount } from "../lib/useAnimatedMount";

/* ---- DropdownMenu (container) ----
   Rendered in a portal with fixed positioning so it never gets clipped by
   ancestors with overflow:hidden/auto. Position is derived from anchorRef. */

interface DropdownMenuProps {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  align?: "left" | "right";
  side?: "bottom" | "top";
  matchWidth?: boolean;
  keyboard?: boolean;
  /** "none" removes the 4px inner padding so sticky section headers sit flush. */
  padding?: "default" | "none";
  className?: string;
  children: ReactNode;
}

export function DropdownMenu({
  open,
  onClose,
  anchorRef,
  align = "left",
  side = "bottom",
  matchWidth = false,
  keyboard = false,
  padding = "default",
  className = "min-w-[160px]",
  children,
}: DropdownMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({});
  const [ready, setReady] = useState(false);
  const { mounted, exiting } = useAnimatedMount(open);

  // Drop the previous session's geometry once the exit animation is over, so a
  // reopen never renders with a stale position/height before it is measured.
  useEffect(() => {
    if (mounted) return;
    setStyle({});
    setReady(false);
  }, [mounted]);

  useLayoutEffect(() => {
    if (!open) return;
    setReady(false);
    const anchor = anchorRef.current;
    const menu = menuRef.current;
    // The portal mounts one tick after `open` flips (useAnimatedMount), so on
    // the first pass there is nothing to measure. Wait for `mounted` rather
    // than positioning with the fallback size, which shifts narrow menus.
    if (!anchor || !menu) return;
    const rect = anchor.getBoundingClientRect();
    // Measure at the width we are about to apply. A fresh menu has no inline
    // width yet, so it is laid out at its shrink-to-fit width, which differs
    // from the trigger: `align="right"` derives the left edge from the measured
    // width, so the very first open lands shifted sideways (later opens reuse
    // the remembered width, which is why it looks self-healing). The height is
    // only used to pick a side, never to cap the menu (see below).
    const inlineWidth = menu.style.width;
    if (matchWidth) menu.style.width = `${rect.width}px`;
    menu.style.maxHeight = "none";
    menu.style.overflowY = "visible";
    const mw = menu.offsetWidth;
    const mh = Math.max(menu.offsetHeight, menu.scrollHeight);
    menu.style.width = inlineWidth;

    const gap = 4;
    const margin = 8;
    let left = align === "right" ? rect.right - mw : rect.left;
    left = Math.max(margin, Math.min(left, window.innerWidth - mw - margin));

    const roomBelow = Math.max(0, window.innerHeight - rect.bottom - gap - margin);
    const roomAbove = Math.max(0, rect.top - gap - margin);
    const fitsBelow = mh <= roomBelow;
    const fitsAbove = mh <= roomAbove;
    // Respect an explicit side first; otherwise prefer below, then flip.
    const preferAbove = side === "top";
    let placeAbove = preferAbove ? fitsAbove || !fitsBelow : !fitsBelow && fitsAbove;
    if (!fitsBelow && !fitsAbove) {
      // Neither side can show the whole list: use the roomier side and scroll.
      placeAbove = roomAbove > roomBelow;
    }

    // The cap comes from the anchor geometry, not from the measured menu height:
    // anchor both edges with `top`/`bottom` and the menu can never leave the
    // viewport, even if a measurement was stale or the list grows later. It just
    // scrolls inside the room it was given.
    const maxHeight = placeAbove ? roomAbove : roomBelow;
    setStyle({
      left,
      transformOrigin: `${Math.max(0, Math.min(mw, rect.left + rect.width / 2 - left))}px ${placeAbove ? "bottom" : "top"}`,
      ...(placeAbove
        ? { bottom: window.innerHeight - rect.top + gap }
        : { top: rect.bottom + gap }),
      width: matchWidth ? rect.width : undefined,
      maxHeight,
      overflowY: "auto",
      overscrollBehavior: "contain",
    });
    setReady(true);
  }, [open, mounted, anchorRef, align, side, matchWidth]);

  useEffect(() => {
    if (!open) return;
    // Capture phase: an open menu consumes Escape before a parent Modal's
    // document-level listener can close the whole dialog.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (keyboard) {
        const anchor = anchorRef.current;
        const trigger = anchor instanceof HTMLButtonElement ? anchor : anchor?.querySelector("button");
        trigger?.focus({ preventScroll: true });
      }
      onClose();
    };
    const onResize = () => onClose();
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, onClose, keyboard, anchorRef]);

  useEffect(() => {
    if (open && ready && keyboard) {
      menuRef.current?.querySelector<HTMLElement>("button:enabled, input:enabled:not([type=hidden])")?.focus();
    }
  }, [open, ready, keyboard]);

  if (!mounted) return null;

  return createPortal(
    <>
      <div
        inert={exiting}
        className="fixed inset-0 z-menu-backdrop"
        onClick={onClose}
        onContextMenu={(e) => { e.preventDefault(); onClose(); }}
      />
      <div
        inert={exiting}
        ref={menuRef}
        data-menu-root=""
        data-glass-surface
        className={`fixed z-menu bg-elevated border border-strong rounded-control shadow-popover ${
          padding === "none" ? "" : "p-1"
        } ${
          style.bottom !== undefined ? "motion-menu-up" : "motion-menu"
        } ${exiting ? "motion-exit" : ""} ${className}`}
        style={{ ...style, visibility: ready ? "visible" : "hidden" }}
        onKeyDown={keyboard ? navigateMenu : undefined}
      >
        {children}
      </div>
    </>,
    // Fullscreen elements sit above portals attached to the body.
    document.fullscreenElement?.contains(anchorRef.current) ? document.fullscreenElement : document.body,
  );
}

/* ---- DropdownMenuItem ---- */

export function navigateMenu(event: ReactKeyboardEvent<HTMLDivElement>) {
  // Portalled submenus bubble through React. Let them and embedded form
  // controls handle their own arrows, Home and End.
  const target = event.target;
  if (event.defaultPrevented || !(target instanceof Element) || !event.currentTarget.contains(target)
    || target.closest('input, textarea, select, [contenteditable="true"]')) return;
  const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
  const at = options.indexOf(document.activeElement as HTMLButtonElement);
  const next = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1
    : event.key === "ArrowDown" ? (at + 1) % options.length
      : event.key === "ArrowUp" ? (at <= 0 ? options.length - 1 : at - 1) : -1;
  if (!options[next]) return;
  event.preventDefault();
  event.stopPropagation();
  options[next].focus();
}

interface DropdownMenuItemProps {
  onClick: React.MouseEventHandler<HTMLButtonElement>;
  danger?: boolean;
  active?: boolean;
  /** null reserves the icon column for a row without its own icon. */
  icon?: ReactNode;
  reserveCheck?: boolean;
  /** false reserves the arrow column for adjacent submenu rows. */
  submenu?: boolean;
  className?: string;
  children: ReactNode;
}

export function DropdownMenuItem({ onClick, danger, active, icon, reserveCheck, submenu, className = "", children }: DropdownMenuItemProps) {
  const hasIcons = icon !== undefined;
  const check = (reserveCheck || active !== undefined) && (
    <Check aria-hidden size={15} className={`${hasIcons ? "ml-auto" : ""} ${active && !danger ? "text-[var(--accent-text)]" : "invisible"}`} />
  );
  return (
    <button
      onClick={onClick}
      data-active={active && !danger ? "true" : undefined}
      data-menu-option=""
      aria-pressed={danger ? undefined : active}
      data-state-layer={!danger ? "" : undefined}
      className={`w-full flex items-center gap-2.5 text-left px-3 py-1.5 text-body leading-5 rounded-chip transition-colors [&>svg]:shrink-0 ${
        danger
          ? "theme-hover-danger text-danger hover:bg-danger/10"
          : "text-secondary"
      } ${className}`}
    >
      {hasIcons ? <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">{icon}</span> : check}
      {children}
      {hasIcons && check}
      {submenu !== undefined && <ChevronRight aria-hidden size={12} className={submenu ? "text-muted" : "invisible"} />}
    </button>
  );
}

/* ---- DropdownMenuDivider ---- */

export function DropdownMenuDivider({ className = "mx-2 my-1" }: { className?: string }) {
  // At fractional display scales a 1px fill can span one or two device rows
  // depending on its Y position. A border snaps the line width independently.
  return <div role="separator" className={`border-t border-[color:var(--stroke-default)] ${className}`} />;
}
