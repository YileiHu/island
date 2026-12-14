import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Funnel, MoreHorizontal, X } from "lucide-react";
import { useToolbar, type ToolbarContribution } from "./ToolbarProvider";
import { DropdownMenu } from "../DropdownMenu";
import SearchInput from "../SearchInput";
import Button from "../Button";
import WritingFocusButton from "../WritingFocusButton";
import { useT } from "../../i18n";
import { canNavigate } from "../../lib/workspace/navigation";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { useSettings } from "../../lib/settings";
import { shortcutTitle } from "../../lib/useShortcuts";
import { formatShortcut } from "../../shared/shortcuts";

function HistoryButtons() {
  const { t } = useT();
  const { state, navigateHistory } = useWorkspace();
  const { values: { shortcuts } } = useSettings();
  return (
    <div className="flex shrink-0 items-center">
      {([-1, 1] as const).map(step => {
        const back = step === -1;
        const Icon = back ? ArrowLeft : ArrowRight;
        const label = t[back ? "workspace.historyBack" : "workspace.historyForward"];
        const keys = back ? shortcuts.historyBack : shortcuts.historyForward;
        return (
          <Button key={step} variant="ghost" size="icon-sm"
            title={shortcutTitle(label, formatShortcut(keys).join("+"))} aria-label={label}
            disabled={!canNavigate(state, step)} onClick={() => navigateHistory(step)}>
            <Icon size={16} />
          </Button>
        );
      })}
    </div>
  );
}

interface Props {
  scopeKey: string;
  fallback?: ToolbarContribution;
  writingFocus?: { active: boolean; toggle: () => void };
}

/** Search, the active mode switch and the primary action never move. */
type Overflow = "none" | "controls" | "actions" | "both";

export default function AppToolbar({ scopeKey, fallback, writingFocus }: Props) {
  const { t, lang } = useT();
  const documentScope = scopeKey.startsWith("doc:");
  const contribution = useToolbar(scopeKey);
  const base = contribution ?? fallback;
  const model = writingFocus?.active && base
    ? { ...base, controls: undefined, actions: undefined }
    : base;
  const barRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const filter = model?.search;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const expanded = !!filter && (filter.id === expandedId || !!filter.value);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setExpandedId(null); }, [filter?.id]);
  const collapse = () => {
    filter?.onChange("");
    setExpandedId(null);
    toggleRef.current?.focus();
  };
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
    model?.tabs, model?.search, expanded, model?.controls, model?.actions, model?.trailing, writingFocus,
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
    }, 0) + Math.max(0, children.length - 1) * (documentScope ? 4 : 8);
    const search = searchRef.current;
    const left = expanded && leftElement
      ? parseFloat(getComputedStyle(leftElement).minWidth)
      : naturalLeft;
    const searchMin = search ? parseFloat(getComputedStyle(search).minWidth) + 8 : 0;
    const scope = search && tabsRef.current ? tabsRef.current.offsetWidth + 8 : 0;
    const trailing = trailingRef.current?.offsetWidth ?? 0;
    const reserved = 32 + left + searchMin + scope + (trailing ? trailing + 8 : 0);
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
  }, [overflow, width, model, scopeKey, documentScope, expanded]);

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
      className="relative z-10 h-11 flex-shrink-0 flex items-center gap-2 px-4 border-b border-strong/25 toolbar-band"
    >
      <div ref={leftRef} className={`flex-1 flex items-center ${documentScope ? "gap-1" : "gap-2"} [&>h1]:text-section [&>h1]:font-semibold [&>h1]:text-primary ${expanded ? "min-w-56" : "min-w-0"}`}>
        <HistoryButtons />
        {model.title}
        {model.subtitle}
        {!model.search && tabs}
      </div>
      {filter && (
        <div ref={searchRef} className={expanded ? "flex w-80 min-w-40 items-center gap-1" : "min-w-8"}>
          {expanded && <SearchInput ref={inputRef} wrapperClassName="min-w-0 flex-1" value={filter.value}
            onChange={filter.onChange} placeholder={filter.placeholder} aria-label={filter.placeholder} icon={Funnel}
            onKeyDown={event => {
              if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
              event.stopPropagation();
              collapse();
            }} />}
          <Button ref={toggleRef} variant="ghost" size="icon-sm" active={expanded} aria-expanded={expanded}
            title={expanded ? t["library.closeFilter"] : filter.placeholder}
            aria-label={expanded ? t["library.closeFilter"] : filter.placeholder}
            onClick={() => {
              if (expanded) return collapse();
              setExpandedId(filter.id);
              requestAnimationFrame(() => inputRef.current?.focus());
            }}>
            {expanded ? <X size={16} /> : <Funnel size={16} />}
          </Button>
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
