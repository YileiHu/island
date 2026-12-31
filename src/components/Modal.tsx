import { useEffect, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X, type LucideIcon } from "lucide-react";
import Button from "./Button";
import DiamondRule from "./DiamondRule";
import desk from "./Desk.module.css";
import ScrollFade from "./ScrollFade";
import { useDelayedLoading } from "../lib/useTidePhase";
import { useAnimatedMount } from "../lib/useAnimatedMount";
import { useScrollEdges } from "../lib/useScrollEdges";
import {
  registerModalLayer,
  setModalLayerExiting,
  useModalLayer,
} from "../lib/modalStack";
import { useT } from "../i18n";

type ModalSize = "sm" | "md" | "lg";

/**
 * `default` is the normal panel. `media` is a full-bleed stage for self-drawn
 * media (image viewers): no panel padding, no scrolling body, no edge fades.
 */
type ModalVariant = "default" | "media";

const SIZE_WIDTHS: Record<ModalSize, string> = {
  sm: "400px",
  md: "520px",
  lg: "600px",
};

const MEDIA_MARGIN = 48;

const MEDIA_WIDTH = `calc(100vw - ${MEDIA_MARGIN * 2}px)`;
const MEDIA_HEIGHT = `calc(100vh - ${MEDIA_MARGIN * 2}px)`;

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function tabStops(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.tabIndex >= 0 && !el.matches(":disabled") &&
      !el.closest("[inert], [hidden]") && el.checkVisibility({ visibilityProperty: true }),
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  icon?: LucideIcon;
  width?: string;
  size?: ModalSize;
  /**
   * `media` drops the panel padding and body scrolling for self-drawn stages
   * (image viewers). Scroll indicators, `size` and `position` are
   * ignored. Defaults to `default`.
   */
  variant?: ModalVariant;
  /** Defaults to center; `top` is reserved for an explicitly top-aligned picker. */
  position?: "top" | "center";
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Non-destructive icon actions shown next to the title, before the close button. */
  headerActions?: ReactNode;
  /** Keep navigation beside the title when it fits, otherwise wrap it below. */
  headerTabs?: ReactNode;
  /** Also receive paste when focus stays on a header action or tab. */
  onPaste?: React.ClipboardEventHandler<HTMLDivElement>;
  /** Capture focus and dismissal while the final panel is being prepared. */
  pending?: boolean;
  mediaControlsHidden?: boolean;
  scrollIndicator?: "fade" | "scrollbar" | "none";
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Every dialog goes through this component, so layering is centralized in
 * `modalStack.ts`: only the top layer handles Escape, lower layers are inert,
 * and the exit animation keeps its stack slot until it actually unmounts.
 */
export default function Modal({
  open,
  onClose,
  title,
  icon: Icon,
  width,
  size,
  variant = "default",
  position = "center",
  closeOnBackdrop = true,
  closeOnEscape = true,
  initialFocusRef,
  headerActions,
  headerTabs,
  onPaste,
  pending = false,
  mediaControlsHidden = false,
  scrollIndicator = "fade",
  children,
  footer,
}: ModalProps) {
  const { t } = useT();
  const { mounted, exiting } = useAnimatedMount(open);
  const isMedia = variant === "media";
  const showFades = !isMedia && scrollIndicator === "fade";
  const showProgress = useDelayedLoading(pending && open);
  const panelRef = useRef<HTMLDivElement>(null);
  const [setBodyScrollEl, bodyScrollEdges] = useScrollEdges<HTMLDivElement>();
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const layerId = useId();
  const { depth, isTop } = useModalLayer(layerId);
  const isTopRef = useRef(isTop);
  isTopRef.current = isTop;
  // Keep the covered dialog's backdrop and fade the new top backdrop in. The
  // background gets darker but the covered panel dims
  // smoothly and the background never brightens first.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const openRef = useRef(open);
  openRef.current = open;
  const closeOnEscapeRef = useRef(closeOnEscape);
  closeOnEscapeRef.current = closeOnEscape;

  // Capture the trigger before this dialog makes any dialog underneath inert.
  useLayoutEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    if (mounted && active === document.body && restoreFocusRef.current?.isConnected) return;
    // A rapid close/reopen can fire while focus is still inside this panel;
    // keep the original trigger instead of restoring to a node that is about
    // to be replaced.
    if (active instanceof HTMLElement && panelRef.current?.contains(active)) return;
    restoreFocusRef.current = active instanceof HTMLElement ? active : null;
  }, [open]);

  useLayoutEffect(() => {
    if (!mounted) return;
    return registerModalLayer(layerId, {
      getOnClose: () => {
        if (openRef.current) onCloseRef.current();
      },
      getCloseOnEscape: () => openRef.current && closeOnEscapeRef.current,
    });
  }, [mounted, layerId]);

  useEffect(() => {
    if (mounted) setModalLayerExiting(layerId, exiting);
  }, [mounted, exiting, layerId]);

  useEffect(() => {
    if (!open || !mounted) return;

    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel || !isTopRef.current) return;
      const active = document.activeElement;
      // React's autoFocus already moved focus inside the dialog — keep it.
      if (!initialFocusRef?.current && active instanceof HTMLElement && active !== panel && panel.contains(active)) {
        return;
      }
      const target =
        initialFocusRef?.current ??
        panel.querySelector<HTMLElement>("[autofocus]") ??
        tabStops(panel)[0] ??
        panel;
      target.focus();
    });

    return () => {
      cancelAnimationFrame(raf);
    };
  }, [open, mounted, initialFocusRef]);

  const wasMountedRef = useRef(mounted);
  useEffect(() => {
    const wasMounted = wasMountedRef.current;
    wasMountedRef.current = mounted;
    if (!wasMounted || mounted) return;
    // Restore after the exit animation, when a covered dialog is no longer
    // inert. A dialog that was never on top must not steal focus from the
    // one above it.
    if (!isTopRef.current) return;
    // Wait for the stack pop and the lower dialog's inert removal to commit
    // before focusing back into it.
    let retry = 0;
    let raf = 0;
    const restore = () => {
      const target = restoreFocusRef.current;
      if (!target || !target.isConnected) return;
      const activeDialog = document.querySelector<HTMLElement>(
        '[role="dialog"][aria-modal="true"]',
      );
      // A newer dialog may have opened while this one was exiting; don't steal
      // focus from it.
      if (activeDialog && !activeDialog.contains(target)) return;
      target.focus();
      // The lower dialog may still be inert for one more paint after the stack
      // pop; retry once it has been released.
      if (document.activeElement !== target && retry < 1) {
        retry += 1;
        raf = requestAnimationFrame(restore);
      }
    };
    const timer = setTimeout(restore, 0);
    return () => {
      clearTimeout(timer);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [mounted]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isTop || e.defaultPrevented || e.nativeEvent.isComposing || e.key !== "Tab") return;
    const panel = panelRef.current;
    if (!panel) return;
    // React portals bubble events through the React tree, so a dialog opened
    // from inside this one can reach this handler. Only trap Tab for our own
    // DOM subtree.
    if (!(e.target instanceof Node) || !panel.contains(e.target)) return;

    const nodes = tabStops(panel);
    if (nodes.length === 0) {
      e.preventDefault();
      panel.focus();
      return;
    }

    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;

    const outside = !(active instanceof HTMLElement) || !nodes.includes(active);
    if (e.shiftKey && (active === first || outside)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || outside)) {
      e.preventDefault();
      first.focus();
    }
  };

  if (!mounted) return null;

  const panelWidth = width ?? (isMedia ? MEDIA_WIDTH : size ? SIZE_WIDTHS[size] : "420px");
  const topAligned = position === "top" && !isMedia;

  const header = pending ? <h2 className="sr-only" id={titleId}>{title}</h2> :
    title !== undefined ? (
      isMedia ? (
        // The media stage floats its chrome over the picture so the artwork
        // gets the whole panel; the title stays for the accessible name only.
        <div className={`pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-end gap-1 px-3 pt-3 transition-opacity ${
          mediaControlsHidden ? "opacity-0 focus-within:opacity-100 [&>*]:pointer-events-none" : ""
        }`}>
          <h2 id={titleId} className="sr-only">{title}</h2>
          {headerActions ? (
            <div className="pointer-events-auto flex items-center gap-1">{headerActions}</div>
          ) : null}
          <Button
            variant="soft"
            size="icon-sm"
            className="pointer-events-auto"
            onClick={onClose}
            title={t["common.close"]}
            aria-label={t["common.close"]}
          >
            <X size={18} />
          </Button>
        </div>
      ) : (
        <div className={`mb-5 flex shrink-0 justify-between gap-3 ${headerTabs ? "items-start" : "items-center"}`}>
          <div className={headerTabs ? "flex min-w-0 flex-1 flex-wrap items-center gap-3" : "contents"}>
            <div className={`flex min-w-0 items-center gap-2 ${headerTabs ? "min-h-8 flex-auto" : "flex-1"}`}>
              {Icon && <Icon size={18} className="flex-shrink-0 text-[var(--accent-text)]" />}
              <h2
                id={titleId}
                data-tooltip={title}
                className="min-w-0 truncate text-section font-semibold tracking-[.025em] text-primary [font-family:var(--font-display)]"
              >
                {title}
              </h2>
              {!headerTabs && <DiamondRule mirror />}
            </div>
            {headerTabs}
          </div>
          <div className="flex flex-shrink-0 items-center gap-1">
            {headerActions}
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              title={t["common.close"]}
              aria-label={t["common.close"]}
            >
              <X size={18} />
            </Button>
          </div>
        </div>
      )
    ) : null;

  const footerNode =
    footer !== undefined ? (
      <div
        className={`flex flex-wrap items-center justify-end gap-2 ${
          isMedia
            ? "mt-0 px-4 pb-3"
            : "mt-4 shrink-0 border-t border-[color:var(--stroke-subtle)] pt-4"
        }`}
      >
        {footer}
      </div>
    ) : null;

  return createPortal(
    <div
      className={`fixed inset-0 flex ${
        topAligned ? "items-start pt-[20vh]" : "items-center"
      } justify-center`}
      style={{ zIndex: 50 + depth }}
      data-modal-layer={depth}
      inert={!isTop || exiting}
      aria-hidden={!isTop || undefined}
    >
      <div
        data-modal-backdrop={pending ? undefined : true}
        className={pending ? `fixed inset-0 ${showProgress ? "bg-surface/80 motion-overlay" : ""}` : `fixed inset-0 bg-overlay/60 ${exiting ? "motion-exit" : "motion-overlay"}`}
        onClick={isTop && !exiting && closeOnBackdrop ? onClose : undefined}
      />
      <div
        ref={panelRef}
        data-modal-panel={pending ? undefined : isMedia ? "media" : "form"}
        role="dialog"
        aria-modal={isTop}
        aria-labelledby={title !== undefined ? titleId : undefined}
        tabIndex={-1}
        onKeyDownCapture={(event) => {
          if (!isTop || event.key !== "Enter" || !event.currentTarget.contains(event.target as Node)) return;
          // Let the IME commit its candidate without also submitting the field.
          if (event.nativeEvent.isComposing) {
            event.stopPropagation();
          } else if (event.repeat && (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement)) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        onKeyDown={handleKeyDown}
        onPaste={onPaste}
        aria-busy={pending || undefined}
        className={pending ? "relative max-w-[calc(100vw-32px)] focus:outline-none" : `relative bg-surface border border-strong rounded-card shadow-modal ${
          isMedia ? "p-0" : `${desk.materials} p-6`
        } focus:outline-none flex flex-col overflow-hidden ${
          isMedia ? "" : "max-h-[calc(100vh-48px)] max-w-[calc(100vw-32px)]"
        } motion-pop ${exiting ? "motion-exit-pop" : ""}`}
        style={{
          width: pending ? undefined : panelWidth,
          ...(isMedia
            ? { height: MEDIA_HEIGHT, maxHeight: MEDIA_HEIGHT }
            : {}),
        }}
      >
        {header}
        <div
          ref={showFades ? setBodyScrollEl : undefined}
          className={`relative min-h-0 flex-auto ${
            isMedia ? "overflow-hidden" : scrollIndicator === "scrollbar" ? "overflow-y-auto" : "overflow-y-auto scrollbar-none"
          }`}
        >
          {showFades && bodyScrollEdges.top && <ScrollFade side="top" />}
          {pending ? <div className={showProgress ? "flex flex-col items-center gap-2" : "invisible pointer-events-none"}>
            {children}
            {showProgress && <Button variant="ghost" size="xs" onClick={onClose}>{t["common.cancel"]}</Button>}
          </div> : children}
          {showFades && bodyScrollEdges.bottom && <ScrollFade side="bottom" />}
        </div>
        {footerNode}
      </div>
    </div>,
    document.body,
  );
}
