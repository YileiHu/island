import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from "react";
import ContextMenu, { type MenuItem } from "../components/ContextMenu";
import { useAnimatedMount } from "./useAnimatedMount";

interface ContextMenuOptions {
  // Runs once when the menu closes, so callers can undo transient DOM state
  // (e.g. the highlighted table cell the actions target).
  onClose?: () => void;
  // Pointer activation keeps the caller's editor or field focused until the
  // command runs. Useful when focusout would commit a transient draft.
  preserveFocus?: boolean;
  keyboard?: boolean;
}

interface CtxState extends ContextMenuOptions {
  x: number;
  y: number;
  items: MenuItem[];
}

interface CtxValue {
  open: (state: CtxState) => void;
  close: () => void;
}

let sidebarMenuId = 0;
const Ctx = createContext<CtxValue | null>(null);

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [ctx, setCtx] = useState<CtxState | null>(null);
  // Keep the last menu state so it can render through its exit animation
  const lastCtx = useRef<CtxState | null>(null);
  if (ctx) lastCtx.current = ctx;

  const open = useCallback((state: CtxState) => {
    // A menu opened while another is still up replaces it without closing it,
    // so run the outgoing cleanup here as well.
    const current = lastCtx.current;
    if (current?.onClose) {
      lastCtx.current = { ...current, onClose: undefined };
      current.onClose();
    }
    setCtx(state);
  }, []);
  const close = useCallback(() => {
    const current = lastCtx.current;
    if (current?.onClose) {
      const pending = current.onClose;
      lastCtx.current = { ...current, onClose: undefined };
      pending();
    }
    setCtx(null);
  }, []);

  const { mounted, exiting } = useAnimatedMount(ctx !== null);
  useEffect(() => {
    // Menu callbacks can retain an editor, its document and private captions.
    const discard = () => {
      close();
      lastCtx.current = null;
    };
    window.addEventListener("vault:locked", discard);
    return () => window.removeEventListener("vault:locked", discard);
  }, [close]);

  return (
    <Ctx.Provider value={{ open, close }}>
      {children}
      {mounted && lastCtx.current && (
        <ContextMenu
          items={lastCtx.current.items}
          position={{ x: lastCtx.current.x, y: lastCtx.current.y }}
          onClose={close}
          preserveFocus={lastCtx.current.preserveFocus}
          keyboard={lastCtx.current.keyboard}
          exiting={exiting}
        />
      )}
    </Ctx.Provider>
  );
}

export function useContextMenu() {
  const context = useContext(Ctx);
  if (!context) throw new Error("useContextMenu must be used within ContextMenuProvider");

  const onContextMenu = useCallback(
    (e: React.MouseEvent, items: MenuItem[], options?: ContextMenuOptions) => {
      e.preventDefault();
      const row = e.currentTarget;
      if (row instanceof HTMLElement && row.closest("[data-sidebar-tree]")) {
        const keyboard = e.button === 0;
        const rect = row.getBoundingClientRect();
        const token = String(++sidebarMenuId);
        row.dataset.menuOpen = token;
        context.open({
          x: keyboard ? rect.left + 16 : e.clientX, y: keyboard ? rect.bottom : e.clientY,
          items, ...options, keyboard,
          onClose: () => {
            if (row.dataset.menuOpen === token) delete row.dataset.menuOpen;
            if (keyboard && row.isConnected) row.focus({ preventScroll: true });
            options?.onClose?.();
          },
        });
      } else context.open({ x: e.clientX, y: e.clientY, items, ...options });
    },
    [context],
  );

  return { onContextMenu };
}
