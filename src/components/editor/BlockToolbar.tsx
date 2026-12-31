import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AlignCenter, AlignLeft, AlignRight, ChevronLeft, MoreHorizontal } from "lucide-react";
import { EditorView } from "@codemirror/view";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import desk from "../Desk.module.css";
import styles from "./NotePage.module.css";
import { textCommands, textTarget } from "./textToolbar";
import type { useSlashInsert } from "./slashInsert";
import { standaloneMarkdown } from "./blockState";
import Button from "../Button";
import SelectButton from "../SelectButton";
import PromptModal from "../PromptModal";
import { DropdownMenu, DropdownMenuItem } from "../DropdownMenu";
import { menuColumns, type MenuItem } from "../MenuRows";
import { holdContainerDrafts } from "./containers/bind";
import { embedOpener, toolbarCommands, type ToolbarPrompt, type ToolbarTarget } from "./blockToolbarActions";

const BLOCK_SELECTOR = ".cm-md-block-widget[data-block-kind], .cm-md-embed-inline";
const TOOLBAR_FOCUS_EVENT = "island-block-toolbar-focus";
const TOOLBAR_GAP = 8;

export function SlashInsertMenu({ slash, choose }: {
  slash: ReturnType<typeof useSlashInsert>; choose: (index: number) => void;
}) {
  const { t } = useT();
  return <>
    <span ref={slash.anchor} aria-hidden className="fixed pointer-events-none" />
    <DropdownMenu open={slash.options.length > 0} onClose={slash.close} anchorRef={slash.anchor} className="w-56">
      <div onMouseDown={e => e.preventDefault()}>
        <div className="px-3 py-1 text-caption font-medium text-tertiary">{t["format.quick"]}</div>
        {slash.options.map((option, i) => (
          <DropdownMenuItem key={option.kind} icon={option.icon} active={slash.index === i} onClick={() => choose(i)}>
            <span ref={i === slash.index ? slash.active : undefined}>{option.label}</span>
          </DropdownMenuItem>
        ))}
        <div className="px-3 py-1 text-caption text-tertiary">{t["format.keys"]}</div>
      </div>
    </DropdownMenu>
  </>;
}

const ALIGN_OPTIONS = [
  ["left", "blockTable.alignLeft", AlignLeft],
  ["center", "blockTable.alignCenter", AlignCenter],
  ["right", "blockTable.alignRight", AlignRight],
] as const;

interface Placement {
  x: number;
  y: number;
  width: number;
  side: "above" | "below" | "dock";
  measured: boolean;
}

function samePlacement(a: Placement, b: Placement): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.side === b.side
    && a.measured === b.measured;
}

function fitControls(row: HTMLElement, available: number, preferred: readonly number[]): number[] {
  const rect = row.getBoundingClientRect();
  const widths = Array.from(row.children, (control) => control.getBoundingClientRect().width);
  const moreWidth = widths.pop() ?? 0;
  const indices = widths.map((_, index) => index);
  const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
  const widthWithoutMenu = rect.width - moreWidth - (widths.length ? gap : 0);
  if (widthWithoutMenu <= available) return indices;

  const allControls = widths.reduce((total, width) => total + width + gap, 0);
  // Leave room for the More button, padding and borders.
  let remaining = available - (rect.width - allControls);
  const visible: number[] = [];
  for (const index of [...new Set([...preferred, ...indices])]) {
    const needed = widths[index] + gap;
    if (needed > remaining) continue;
    visible.push(index);
    remaining -= needed;
  }
  return visible;
}

function selectionBounds({ view, text }: ToolbarTarget) {
  if (!text) return null;
  const a = view.coordsAtPos(text.from, 1), b = view.coordsAtPos(text.to, -1);
  if (!a && !b) return null;
  const start = a ?? b!, end = b ?? a!;
  const sameLine = Math.abs(start.top - end.top) < 3;
  const anchor = text.head === text.from ? start : end;
  const x = sameLine ? Math.min(start.left, end.left) : anchor.left;
  return new DOMRect(x, start.top, sameLine ? Math.abs(end.left - start.left) : 0, end.bottom - start.top);
}

function locate(
  target: ToolbarTarget, pane: HTMLElement, toolbar: HTMLElement | null, floatingHeight: number,
): Placement | null {
  const hosts = target.widget.querySelectorAll(":scope > .cm-md-embed-host");
  const host = target.node.closest(".cm-md-embed-host") ?? (hosts.length === 1 ? hosts[0] : null);
  const surface = host ?? target.widget.querySelector(
    ":scope > .md-table-wrap, :scope > .markdown-preview > .callout, :scope > .cm-md-math-preview",
  ) ?? target.widget;
  const isFormula = surface.classList.contains("cm-md-math-preview");
  const rect = target.text ? selectionBounds(target) : (isFormula ? target.widget : surface).getBoundingClientRect();
  if (!rect) return null;
  const formula = isFormula ? surface.querySelector(".katex-html") : null;
  let horizontal = target.text ? rect : surface.getBoundingClientRect();
  if (formula?.childNodes.length) {
    const range = document.createRange();
    range.selectNodeContents(formula);
    const bounds = range.getBoundingClientRect();
    if (bounds.width > 0) horizontal = bounds;
  }
  const caption = target.widget.querySelector(":scope > .md-block-caption")?.getBoundingClientRect();
  const paneRect = pane.getBoundingClientRect();
  const field = target.view.state.facet(standaloneMarkdown);
  // Standalone fields grow with the surrounding page, which owns clipping.
  const bounds = field ? pane.closest(".overflow-y-auto")?.getBoundingClientRect() : paneRect;
  let top = Math.max(0, bounds?.top ?? 0);
  let bottom = Math.min(window.innerHeight, bounds?.bottom ?? window.innerHeight);
  for (let parent = target.widget.parentElement; parent && parent !== pane; parent = parent.parentElement) {
    if (!parent.classList.contains("cm-scroller") || parent.parentElement?.classList.contains("markdown-editor-field")) continue;
    const clip = parent.getBoundingClientRect();
    top = Math.max(top, clip.top);
    bottom = Math.min(bottom, clip.bottom);
  }
  const after = Math.max(rect.bottom, caption?.bottom ?? 0);
  if (rect.height === 0 || rect.bottom <= top || rect.top >= bottom) return null;
  const left = Math.max(0, paneRect.left) + 8;
  const right = Math.min(window.innerWidth, paneRect.right) - 8;
  const width = right - left;
  if (width <= 0) return null;
  // The first render is only for measurement. Its provisional coordinates
  // never reach the screen, including when switching between block types.
  if (!toolbar?.offsetHeight) return { x: left, y: top, width, side: "above", measured: false };
  const barWidth = Math.min(width, toolbar.offsetWidth);
  const barHeight = toolbar.dataset.placement === "dock" ? floatingHeight || toolbar.offsetHeight : toolbar.offsetHeight;
  const above = rect.top - TOOLBAR_GAP - barHeight;
  const below = after + TOOLBAR_GAP;
  const side = above >= top ? "above" : below + barHeight <= bottom ? "below" : field ? "above" : "dock";
  return { x: Math.max(left, Math.min((horizontal.left + horizontal.right - barWidth) / 2, right - barWidth)),
    y: side === "above" ? Math.max(top, above) : below, width, side, measured: true };
}

function targetOf(widget: HTMLElement, node: HTMLElement): ToolbarTarget | null {
  const editor = widget.closest<HTMLElement>(".cm-editor");
  const view = editor && EditorView.findFromDOM(editor);
  return view ? { view, widget, node } : null;
}

export function useBlockToolbar(
  mountRef: RefObject<HTMLDivElement | null>, enabled: boolean,
) {
  const { t } = useT();
  const showToast = useToast();
  const [current, setCurrent] = useState<{
    target: ToolbarTarget;
    placement: Placement;
    doc: EditorView["state"]["doc"];
    opener: HTMLElement | null;
  } | null>(null);
  const [more, setMore] = useState(false);
  const [group, setGroup] = useState<MenuItem | null>(null);
  const [prompt, setPrompt] = useState<ToolbarPrompt | null>(null);
  const [fit, setFit] = useState<{ signature: string; width: number; visible: number[] } | null>(null);
  const promptActive = useRef(false);
  const hover = useRef<HTMLElement | null>(null);
  const pinned = useRef<ToolbarTarget | null>(null);
  const release = useRef<(() => void) | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const measureRow = useRef<HTMLDivElement>(null);
  const floatingHeight = useRef(0);
  const moreButton = useRef<HTMLSpanElement>(null);
  const groupBack = useRef<HTMLSpanElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const refresh = useRef<() => void>(() => {});
  const leave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const hold = useCallback((target: ToolbarTarget) => {
    if (pinned.current === target) return;
    release.current?.();
    pinned.current = target;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    release.current = holdContainerDrafts(target.widget);
  }, []);

  const unpin = useCallback((restore: boolean) => {
    const target = pinned.current;
    pinned.current = null;
    if (restore && target?.widget.isConnected) {
      const prior = previousFocus.current;
      if (prior && target.view.dom.contains(prior) && prior.isConnected) prior.focus({ preventScroll: true });
      else target.view.focus();
    }
    release.current?.();
    release.current = null;
    refresh.current();
  }, []);

  const cancelLeave = useCallback(() => clearTimeout(leave.current), []);
  const delayLeave = useCallback(() => {
    cancelLeave();
    leave.current = setTimeout(() => {
      const toolbar = bar.current;
      if (promptActive.current || toolbar?.matches(":hover") || toolbar?.contains(document.activeElement)
        || toolbar?.querySelector('[aria-expanded="true"]')) return;
      hover.current = null;
      unpin(false);
    }, 160);
  }, [cancelLeave, unpin]);

  useEffect(() => {
    const pane = mountRef.current;
    if (!enabled || !pane) {
      setCurrent(null);
      setMore(false);
      setGroup(null);
      setPrompt(null);
      promptActive.current = false;
      return;
    }
    let frame = 0;
    let focusToolbar = false;
    let dragging = false;
    let extending = false;
    let composing = false;
    const editor = () => {
      const root = document.activeElement?.closest<HTMLElement>(".cm-editor");
      if (!root || !pane?.contains(root)) return null;
      return EditorView.findFromDOM(root);
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(pane);
    let observed: HTMLElement | null = null;
    let previousTarget: ToolbarTarget | null = null;
    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const pointed = hover.current?.isConnected ? hover.current : null;
        const over = pointed?.closest<HTMLElement>(BLOCK_SELECTOR) ?? null;
        const selections = pane!.querySelectorAll<HTMLElement>(
          ".cm-md-block-selected, [data-container-edit][data-block-kind]",
        );
        const selected = selections[selections.length - 1];
        const widget = over && (!selected || !over.contains(selected)) ? over : selected ?? over;
        const pin = pinned.current;
        const held = pin?.widget.isConnected && (!pin.text || pin.text.eq(pin.view.state.selection.main))
          ? pin : null;
        const view = editor();
        const text = view && !dragging && !extending && !composing ? textTarget(view) : null;
        const target = held ?? text ?? (widget && !dragging && !extending
          ? targetOf(widget, widget === over ? pointed ?? widget : widget) : null);
        if (target?.widget !== observed) {
          if (observed) resize.unobserve(observed);
          observed = target?.widget ?? null;
          if (observed) resize.observe(observed);
        }
        const sameTarget = target?.widget === previousTarget?.widget && target?.node === previousTarget?.node;
        previousTarget = target;
        const placement = target && locate(target, pane!, sameTarget ? bar.current : null, floatingHeight.current);
        const opener = target && !target.text ? embedOpener(target) : null;
        setCurrent((old) => {
          if (!target || !placement) return null;
          if (old?.target.widget === target.widget && old.target.node === target.node
            && old.target.text === target.text && old.doc === target.view.state.doc && old.opener === opener && samePlacement(placement, old.placement)) return old;
          return { target, placement, doc: target.view.state.doc, opener };
        });
        if (focusToolbar && target && placement) {
          focusToolbar = false;
          hold(target);
          requestAnimationFrame(() => bar.current?.querySelector<HTMLButtonElement>("button")?.focus());
        }
      });
    }
    const pointer = (e: PointerEvent) => {
      if (!(e.target instanceof Element)) return;
      const node = e.target.closest<HTMLElement>(`[data-block-embed-index], ${BLOCK_SELECTOR}`);
      if (node) {
        cancelLeave();
        hover.current = node;
        schedule();
      } else delayLeave();
    };
    const keyFocus = (e: Event) => {
      e.preventDefault();
      hover.current = null;
      focusToolbar = true;
      schedule();
    };
    const leavePane = (e: PointerEvent) => {
      if (e.relatedTarget instanceof Node && bar.current?.contains(e.relatedTarget)) return;
      delayLeave();
    };
    const events = new AbortController();
    const { signal } = events;
    pane.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      dragging = true;
      hover.current = null;
      unpin(false);
    }, { signal, capture: true });
    const releaseDrag = () => { if (dragging) { dragging = false; schedule(); } };
    window.addEventListener("pointerup", releaseDrag, { signal });
    window.addEventListener("pointercancel", releaseDrag, { signal });
    pane.addEventListener("keydown", e => {
      if (e.shiftKey && /^(Arrow|Home|End|Page)/.test(e.key)) extending = true;
      if (pinned.current?.text && !promptActive.current) unpin(false);
      schedule();
    }, { signal, capture: true });
    window.addEventListener("keyup", e => {
      if (e.key === "Shift" && extending) { extending = false; schedule(); }
    }, { signal });
    pane.addEventListener("compositionstart", () => { composing = true; schedule(); }, { signal });
    pane.addEventListener("compositionend", () => { composing = false; schedule(); }, { signal });
    pane.addEventListener("focusout", schedule, { signal });
    document.addEventListener("selectionchange", schedule, { signal });
    const observer = new MutationObserver(schedule);
    observer.observe(pane, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "data-block-editor"] });
    pane.addEventListener("pointerover", pointer);
    pane.addEventListener("pointerleave", leavePane);
    pane.addEventListener("focusin", schedule);
    pane.addEventListener(TOOLBAR_FOCUS_EVENT, keyFocus);
    document.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    refresh.current = schedule;
    schedule();
    return () => {
      refresh.current = () => {};
      cancelLeave();
      cancelAnimationFrame(frame);
      events.abort();
      observer.disconnect();
      resize.disconnect();
      pane.removeEventListener("pointerover", pointer);
      pane.removeEventListener("pointerleave", leavePane);
      pane.removeEventListener("focusin", schedule);
      pane.removeEventListener(TOOLBAR_FOCUS_EVENT, keyFocus);
      document.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      hover.current = null;
      unpin(false);
    };
  }, [mountRef, enabled, hold, unpin, cancelLeave, delayLeave]);

  useLayoutEffect(() => {
    if (group) groupBack.current?.closest("button")?.focus();
  }, [group]);

  const openPrompt = (item: ToolbarPrompt) => {
    if (!current) return;
    hold(current.target);
    promptActive.current = true;
    setPrompt(item);
  };
  const validText = !current?.target.text || (current.doc === current.target.view.state.doc
    && current.target.text.eq(current.target.view.state.selection.main));
  const commands = enabled && current && validText ? current.target.text
    ? textCommands(current.target, t, openPrompt, () => showToast(t["insert.invalidUrl"], "error"))
    : toolbarCommands(current.target, t, showToast, openPrompt) : null;
  const items = commands ? [...commands.primary, ...commands.secondary] : [];
  const availableWidth = current?.placement.width ?? 0;
  const alignmentSlots = commands?.align ? 1 : 0;
  const captionIndex = items.findIndex((item) => item.commandId === "caption");
  const signature = commands ? JSON.stringify([alignmentSlots, ...items.map((item) =>
    [item.label, Boolean(item.children)])]) : "";
  const fitted = fit?.signature === signature ? fit : null;
  const displayed = fitted?.visible;
  const visibleControls = fitted?.width === availableWidth ? fitted.visible : null;
  const hasOverflow = Boolean(displayed && displayed.length < items.length + alignmentSlots);

  useLayoutEffect(() => {
    const row = measureRow.current;
    if (!row) return;
    const preferred = alignmentSlots ? [0] : [];
    if (captionIndex >= 0) preferred.push(captionIndex + alignmentSlots);
    const compute = () => {
      const visible = fitControls(row, availableWidth, preferred);
      setFit((previous) => previous?.signature === signature && previous.width === availableWidth
        && previous.visible.length === visible.length && previous.visible.every((slot, index) => slot === visible[index])
        ? previous : { signature, width: availableWidth, visible });
    };
    compute();
    const resize = new ResizeObserver(compute);
    resize.observe(row);
    for (const control of row.children) resize.observe(control);
    return () => resize.disconnect();
  }, [signature, availableWidth, alignmentSlots, captionIndex]);

  useLayoutEffect(() => {
    const toolbar = bar.current;
    const pane = mountRef.current;
    if (!current || !toolbar || !pane || !visibleControls) return;
    if (current.placement.side !== "dock") floatingHeight.current = toolbar.offsetHeight;
    const measured = locate(current.target, pane, toolbar, floatingHeight.current);
    if (measured && samePlacement(current.placement, measured)) return;
    setCurrent((previous) => previous === current ? measured && { ...current, placement: measured } : previous);
  }, [current, mountRef, visibleControls]);

  useLayoutEffect(() => {
    if (!more || !visibleControls || hasOverflow) return;
    if (document.activeElement?.closest("[data-menu-root]")) bar.current?.querySelector("button")?.focus();
    setMore(false);
    setGroup(null);
  }, [hasOverflow, more, visibleControls]);

  const closeMore = () => {
    setMore(false);
    setGroup(null);
    if (document.activeElement?.closest("[data-menu-root]")) moreButton.current?.querySelector("button")?.focus();
    if (!promptActive.current && !bar.current?.contains(document.activeElement)) unpin(false);
  };
  const closePrompt = () => { promptActive.current = false; setPrompt(null); unpin(true); };
  const runItem = (item: MenuItem) => {
    item.onClick?.();
    closeMore();
    if (current?.target.text && !promptActive.current) unpin(true);
    refresh.current();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target instanceof Element) && e.target.closest("[data-menu-root]")) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      unpin(true);
      return;
    }
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (!buttons.length) return;
    e.preventDefault();
    buttons[(at + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
  };
  let toolbar = null;
  let measurement = null;
  if (commands && current) {
    const { placement, target } = current;
    const { align } = commands;
    const docked = placement.side === "dock";
    const alignItems = align ? ALIGN_OPTIONS.map(([value, label, Icon]) => ({
      label: t[label], icon: <Icon size={16} />,
      checked: align.value === value, onClick: () => align.change(value),
    })) : [];
    const alignmentControl = align && <div key="alignment" className="inline-flex shrink-0 gap-1" role="group" aria-label={align.label}>
      {alignItems.map((item) => (
        <Button key={item.label} type="button" variant="ghost" size="icon-sm" active={item.checked}
          aria-pressed={item.checked} title={item.label} aria-label={item.label} onClick={() => runItem(item)}>
          {item.icon}
        </Button>
      ))}
    </div>;
    const itemControls = items.map((item) => item.children ? (
      <SelectButton key={item.label} value={String(item.children.findIndex((child) => child.checked))}
        placeholder={item.label} ariaLabel={item.label} variant="pill"
        className={target.text ? "w-28 shrink-0" : "w-32 shrink-0"} keyboard
        options={item.children.map((child, index) => ({ value: String(index), label: child.label, icon: child.icon }))}
        onChange={(value) => {
          const action = item.children?.[Number(value)];
          if (action) runItem(action);
        }} />
    ) : (
      <Button key={item.label} variant={item.danger ? "ghost-danger" : "ghost"} size="icon-sm" title={item.label} aria-label={item.label}
        active={item.checked} aria-pressed={item.checked}
        onClick={() => runItem(item)}>{item.icon}</Button>
    ));
    const controls = alignmentControl ? [alignmentControl, ...itemControls] : itemControls;
    const moreControl = <Button variant="ghost" size="icon-sm" aria-label={t["common.more"]} title={t["common.more"]}
      aria-expanded={more} onClick={() => { setGroup(null); setMore(!more); }}>
      <MoreHorizontal size={16} />
    </Button>;
    const overflow = items.filter((_, index) => displayed && !displayed.includes(index + alignmentSlots));

    if (align && displayed && !displayed.includes(0)) {
      overflow.unshift({ label: align.label, children: alignItems });
    }
    const menuItems = group?.children ?? overflow;
    const columns = menuColumns(menuItems);
    measurement = createPortal(
      <div ref={measureRow} className={`cm-block-toolbar ${desk.materials} ${styles.tools}`} aria-hidden inert
        style={{ position: "fixed", top: 0, left: 0, visibility: "hidden", width: "max-content", maxWidth: "none" }}>
        {controls}<span>{moreControl}</span>
      </div>, document.body,
    );
    toolbar = (
      <div ref={bar} role="toolbar" aria-label={t[target.text ? "format.toolbar" : "blockToolbar.title"]}
        data-glass-surface={docked ? undefined : ""}
        className={`cm-block-toolbar ${desk.materials} ${styles.tools} ${docked ? "" : "cm-block-toolbar-floating"}`}
        data-placement={placement.side}
        style={docked ? undefined : { left: placement.x, top: placement.y, maxWidth: placement.width,
          visibility: placement.measured && visibleControls ? undefined : "hidden" }}
        onPointerEnter={() => { cancelLeave(); if (!target.text) hover.current = target.node; }} onPointerLeave={delayLeave}
        onMouseDown={(e) => {
          if (!(e.target instanceof Element) || e.target.closest("[role=dialog]")) return;
          if (e.target.closest("button")) {
            e.preventDefault();
            hold(target);
          }
        }}
        onFocusCapture={() => hold(target)}
        onBlur={(e) => {
          if (e.relatedTarget instanceof Element && (e.currentTarget.contains(e.relatedTarget)
            || e.relatedTarget.closest("[data-menu-root], [role=dialog]"))) return;
          if (!more && !prompt) unpin(false);
          delayLeave();
        }}
        onKeyDown={onKey}>
        {controls.filter((_, index) => !displayed || displayed.includes(index))}
        {hasOverflow && <span ref={moreButton}>{moreControl}</span>}
        <DropdownMenu open={more && hasOverflow} onClose={closeMore} anchorRef={moreButton} align="right" keyboard>
          {group && <DropdownMenuItem onClick={() => {
            const menu = groupBack.current?.closest("[data-menu-root]");
            setGroup(null);
            requestAnimationFrame(() => menu?.querySelector<HTMLButtonElement>("button")?.focus());
          }}><ChevronLeft size={14} /><span ref={groupBack}>{group.label}</span></DropdownMenuItem>}
          {menuItems.map((item) =>
            <DropdownMenuItem key={item.label} {...columns(item)} danger={item.danger}
              onClick={() => item.children ? setGroup(item) : runItem(item)}>
              <span className="flex-1">{item.label}</span>
            </DropdownMenuItem>)}
        </DropdownMenu>
      </div>
    );
  }
  const docked = current?.placement.side === "dock" ? toolbar : null;
  return {
    docked,
    floating: toolbar ? <>{measurement}{!docked && createPortal(toolbar, document.body)}</> : null,
    dialog: prompt ? <PromptModal open title={prompt.title} initialValue={prompt.value}
        onSubmit={prompt.write} onClose={closePrompt}
        secondaryAction={prompt.clear ? { label: t["blockToolbar.clearCaption"], onClick: () => {
          prompt.clear?.();
          closePrompt();
        } } : undefined} /> : null,
  };
}
