import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useToolbar, type ToolbarContribution } from "./ToolbarProvider";
import { DropdownMenu } from "../DropdownMenu";
import Button from "../Button";
import WritingFocusButton from "../WritingFocusButton";
import { useT } from "../../i18n";

interface Props {
  scopeKey: string;
  fallback?: ToolbarContribution;
  sidebar?: { collapsed: boolean; onToggle: () => void };
  writingFocus?: { active: boolean; toggle: () => void };
}

/** Search, the active mode switch and the primary action never move. */
type Overflow = "none" | "controls" | "actions" | "both";

export default function AppToolbar({ scopeKey, fallback, sidebar: moduleSidebar, writingFocus }: Props) {
  const { t, lang } = useT();
  const contribution = useToolbar(scopeKey);
  const base = contribution ?? fallback;
  const model = writingFocus?.active && base
    ? { ...base, hideSidebar: true, controls: undefined, actions: undefined }
    : base;
  const sidebar = model?.hideSidebar ? undefined : moduleSidebar;
  const barRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const trailingRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const [width, setWidth] = useState(Infinity);
  const [overflow, setOverflow] = useState<Overflow>("none");
  const [moreOpen, setMoreOpen] = useState(false);
  const measuredWidth = useRef({ bar: -1, reserved: -1 });
  // Library sources share a scope. Switching source or search mode can change
  // which groups exist even when the toolbar width stays exactly the same.
  const layout = [
    sidebar, model?.tabs, model?.search, model?.controls, model?.actions, model?.trailing, writingFocus,
  ].map(Boolean).join();

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      setWidth(entries[0]?.contentRect.width ?? el.clientWidth);
    });
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    measuredWidth.current.bar = -1;
    setOverflow("none");
    setMoreOpen(false);
  }, [scopeKey, layout, lang]);

  // Fit the real content instead of guessing from the window width: the same
  // bar can hold a lot on one page (small labels) and nothing on another.
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const widthNow = bar.clientWidth;
    // Keep room for search, the current mode and the primary action. A long
    // document name can truncate without sending unrelated buttons into More.
    const leftElement = leftRef.current;
    const children = Array.from(leftElement?.children ?? []);
    const naturalLeft = children.reduce((sum, child) => {
      // A consistent title budget stops overflow from oscillating when a
      // nested title shrinks and expands as buttons move out of the row.
      if (child.tagName === "H1") return sum + 192;
      return sum + (child.scrollWidth || child.getBoundingClientRect().width);
    }, 0) + Math.max(0, children.length - 1) * 8;
    const search = searchRef.current;
    const left = search && leftElement
      ? parseFloat(getComputedStyle(leftElement).minWidth)
      : naturalLeft;
    const searchMin = search ? parseFloat(getComputedStyle(search).minWidth) + 8 : 0;
    const scope = search && tabsRef.current ? tabsRef.current.offsetWidth + 8 : 0;
    const trailing = trailingRef.current?.offsetWidth ?? 0;
    const reserved = 24 + (sidebar ? 40 : 0) + left + searchMin + scope + (trailing ? trailing + 8 : 0);
    if (overflow !== "none") {
      if (measuredWidth.current.bar === widthNow && measuredWidth.current.reserved === reserved) return;
      setMoreOpen(false);
      setOverflow("none");
      return;
    }
    const controls = controlsRef.current?.offsetWidth ?? 0;
    const actions = actionsRef.current?.offsetWidth ?? 0;
    measuredWidth.current = { bar: widthNow, reserved };

    // Include each group's leading gap; the divider adds a gap and one pixel.
    const available = widthNow - reserved;
    const controlWidth = controls ? controls + 8 : 0;
    const actionWidth = actions ? actions + 8 : 0;
    if (controlWidth + actionWidth + (controls && actions ? 9 : 0) <= available) return;
    const withMore = available - 40;
    // Preserve nearby controls when moving the actions actually saves space.
    if (actionWidth > 40 && controlWidth <= withMore) {
      setOverflow("actions");
    } else if (controls && actionWidth <= withMore) {
      setOverflow("controls");
    } else {
      setOverflow("both");
    }
  }, [overflow, width, model, sidebar, scopeKey]);

  if (!model) return null;

  const overflowControls = overflow === "controls" || overflow === "both";
  const overflowActions = overflow === "actions" || overflow === "both";
  const hasOverflow = Boolean((overflowControls && model.controls) || (overflowActions && model.actions));

  const tabs = model.tabs && (
    <div ref={tabsRef} className="flex shrink-0 items-center">{model.tabs}</div>
  );
  const overflowContent: ReactNode = (
    <>
      {overflowControls && model.controls && (
        <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-line/40 last:border-b-0">
          {model.controls}
        </div>
      )}
      {overflowActions && model.actions && (
        <div className="flex items-center gap-1 px-2 py-1.5">{model.actions}</div>
      )}
    </>
  );

  return (
    <div
      ref={barRef}
      className="relative z-10 h-11 flex-shrink-0 flex items-center gap-2 pl-2 pr-4 border-b border-strong/40 toolbar-band"
    >
      {sidebar && (
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={sidebar.onToggle}
          aria-expanded={!sidebar.collapsed}
          aria-label={sidebar.collapsed ? t["collections.expandSidebar"] : t["collections.collapseSidebar"]}
          title={sidebar.collapsed ? t["collections.expandSidebar"] : t["collections.collapseSidebar"]}
        >
          {sidebar.collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </Button>
      )}
      <div ref={leftRef} className={`flex-1 flex items-center gap-2 [&>h1]:text-section [&>h1]:font-semibold [&>h1]:text-primary ${model.search ? "min-w-40" : "min-w-0"}`}>
        {model.title}
        {model.subtitle}
        {!model.search && tabs}
      </div>
      {model.search && (
        <div ref={searchRef} className="w-80 min-w-32">
          {model.search}
        </div>
      )}
      {model.search && tabs}
      {!overflowControls && model.controls && (
        <div ref={controlsRef} className="flex items-center gap-1.5 flex-shrink-0">
          {model.controls}
        </div>
      )}
      {!overflowControls && model.controls && model.actions && !overflowActions && (
        <div className="w-px h-5 bg-line/70 flex-shrink-0" />
      )}
      {!overflowActions && model.actions && (
        <div ref={actionsRef} className="flex items-center gap-1 flex-shrink-0">
          {model.actions}
        </div>
      )}
      {hasOverflow && (
        <>
          <Button
            ref={moreRef}
            variant="ghost"
            size="icon-sm"
            active={moreOpen}
            aria-expanded={moreOpen}
            aria-label={t["toolbar.more"]}
            onClick={() => setMoreOpen((open) => !open)}
            title={t["toolbar.more"]}
          >
            <MoreHorizontal size={16} />
          </Button>
          <DropdownMenu open={moreOpen} onClose={() => setMoreOpen(false)} anchorRef={moreRef} align="right">
            {overflowContent}
          </DropdownMenu>
        </>
      )}
      {(model.trailing || writingFocus) && (
        <div ref={trailingRef} className="flex flex-shrink-0 items-center gap-1">
          {writingFocus && <WritingFocusButton active={writingFocus.active} onToggle={writingFocus.toggle} />}
          {model.trailing}
        </div>
      )}
    </div>
  );
}
