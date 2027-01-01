import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ArrowUp, Funnel, MoreHorizontal, X } from "lucide-react";
import { useToolbar, type ToolbarContribution } from "./ToolbarProvider";
import type { Breadcrumb } from "../Breadcrumbs";
import { DropdownMenu } from "../DropdownMenu";
import SearchInput from "../SearchInput";
import Button from "../Button";
import { ToolbarGroup } from "../ToolbarControls";
import { useT } from "../../i18n";
import { canNavigate } from "../../lib/workspace/navigation";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { useSettings } from "../../lib/settings";
import { shortcutTitle } from "../../lib/useShortcuts";
import { formatShortcut } from "../../shared/shortcuts";
import desk from "../Desk.module.css";
import { useElementWidth } from "../useElementWidth";

function NavigationButtons({ parent }: { parent?: Breadcrumb }) {
  const { t } = useT();
  const { state, navigateHistory } = useWorkspace();
  const { values: { shortcuts } } = useSettings();
  return (
    <ToolbarGroup>
      {([-1, 1] as const).map(step => {
        const back = step === -1;
        const Icon = back ? ArrowLeft : ArrowRight;
        const label = t[back ? "workspace.historyBack" : "workspace.historyForward"];
        const keys = back ? shortcuts.historyBack : shortcuts.historyForward;
        return (
          <Button key={step} variant="ghost" size="icon-sm"
            title={shortcutTitle(label, formatShortcut(keys).join("+"))} aria-label={label}
            disabled={!canNavigate(state, step)} onClick={() => navigateHistory(step)}>
            <Icon size={16} aria-hidden />
          </Button>
        );
      })}
      <Button variant="ghost" size="icon-sm" disabled={!parent} onClick={parent?.onClick}
        title={parent ? t["workspace.goUpTo"].replace("{name}", () => parent.label) : t["workspace.goUp"]}
        aria-label={t["workspace.goUp"]}>
        <ArrowUp size={16} aria-hidden />
      </Button>
    </ToolbarGroup>
  );
}

interface Props {
  scopeKey: string;
  fallback?: ToolbarContribution;
}

/** Search, the active mode switch and the primary action never move. */
type Overflow = "none" | "controls" | "actions" | "both";

export default function AppToolbar({ scopeKey, fallback }: Props) {
  const { t, lang } = useT();
  const contribution = useToolbar(scopeKey);
  const model = contribution ?? fallback;
  const [barRef, width] = useElementWidth<HTMLDivElement>();
  const navigationRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const filter = model?.search;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const expanded = !!filter && (filter.id === expandedId || !!filter.value);
  // Give the in-place filter the title slot on narrow library pages. Even
  // with the sidebar fully extended, the current mode and import stay visible.
  const compactSearch = expanded && width > 0 && width < 740;
  // Three 32px navigation keys share the row with the expanded filter.
  const hideNavigation = compactSearch && width < 616;
  const toggleRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { setExpandedId(null); }, [filter?.id]);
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
  const [overflow, setOverflow] = useState<Overflow>("none");
  const [moreOpen, setMoreOpen] = useState(false);
  const measuredWidth = useRef({ bar: -1, reserved: -1 });
  // Library sources share a scope. Switching source or search mode can change
  // which groups exist even when the toolbar width stays exactly the same.
  const layout = [
    model?.tabs, model?.search, expanded, compactSearch, model?.controls, model?.actions, model?.trailing,
  ].map(Boolean).join();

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
    const insets = getComputedStyle(bar);
    const widthNow = bar.clientWidth - parseFloat(insets.paddingLeft) - parseFloat(insets.paddingRight);
    // Keep room for search, the current mode and the primary action. A long
    // document name can truncate without sending unrelated buttons into More.
    const leftElement = leftRef.current;
    const children = Array.from(leftElement?.children ?? []);
    const navigation = navigationRef.current?.offsetWidth ?? 0;
    const left = compactSearch ? 0 : children.reduce((sum, child) => {
      // A consistent title budget stops overflow from oscillating when a
      // nested title shrinks and expands as buttons move out of the row.
      if (child.tagName === "H1") return sum + 96;
      return sum + (child.scrollWidth || child.getBoundingClientRect().width);
    }, 0) + Math.max(0, children.length - 1) * 8;
    const search = searchRef.current;
    const searchMin = search ? parseFloat(getComputedStyle(search).minWidth) + (compactSearch ? 0 : 8) : 0;
    const scope = search && tabsRef.current ? tabsRef.current.offsetWidth + 8 : 0;
    const trailing = trailingRef.current?.offsetWidth ?? 0;
    const reserved = (navigation ? navigation + 12 : 0) + left + searchMin + scope + (trailing ? trailing + 8 : 0);
    if (overflow !== "none") {
      if (measuredWidth.current.bar === widthNow && measuredWidth.current.reserved === reserved) return;
      setMoreOpen(false);
      setOverflow("none");
      return;
    }
    const controls = controlsRef.current?.offsetWidth ?? 0;
    const actions = actionsRef.current?.offsetWidth ?? 0;
    measuredWidth.current = { bar: widthNow, reserved };

    // Each visible group takes its measured width plus one 8px gap.
    const available = widthNow - reserved;
    const controlWidth = controls ? controls + 8 : 0;
    const actionWidth = actions ? actions + 8 : 0;
    const moreWidth = 32 + 8;
    // Replacing one icon by an equally wide menu only hides the action.
    if (controlWidth + actionWidth <= Math.max(available, moreWidth)) return;
    const withMore = available - moreWidth;
    // Preserve nearby controls when moving the actions actually saves space.
    if (actionWidth > moreWidth && controlWidth <= withMore) {
      setOverflow("actions");
    } else if (controlWidth > moreWidth && actionWidth <= withMore) {
      setOverflow("controls");
    } else {
      setOverflow("both");
    }
  }, [overflow, width, model, scopeKey, expanded, compactSearch]);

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
        <div className="flex items-center gap-2 border-b border-[color:var(--stroke-default)] px-2 py-1.5 last:border-b-0">
          {model.controls}
        </div>
      )}
      {overflowActions && model.actions && (
        <div className="flex items-center gap-2 px-2 py-1.5">{model.actions}</div>
      )}
    </>
  );

  return (
    <div
      ref={barRef}
      data-module={scopeKey.startsWith("module:") || undefined}
      className={`${desk.materials} relative z-10 h-11 flex-shrink-0 flex items-center gap-2 border-b border-[color:var(--stroke-default)] pl-2 pr-4 toolbar-band`}
    >
      <div ref={navigationRef} data-history="" hidden={hideNavigation} className="mr-1 shrink-0">
        <NavigationButtons parent={model.parent} />
      </div>
      <div ref={leftRef} className={`${compactSearch ? "hidden" : "flex"} min-w-0 grow basis-24 items-center gap-2 [&>h1]:text-section [&>h1]:font-semibold [&>h1]:text-primary`}>
        {model.title}
        {model.subtitle}
        {!model.search && tabs}
      </div>
      {filter && (
        <div ref={searchRef} className={!expanded ? "min-w-8" : `flex items-center gap-1 ${compactSearch ? "min-w-28 flex-1" : "w-80 min-w-40"}`}>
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
        <div ref={controlsRef} className="flex items-center gap-2 flex-shrink-0">
          {model.controls}
        </div>
      )}
      {!overflowActions && model.actions && (
        <div ref={actionsRef} className="flex items-center gap-2 flex-shrink-0">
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
          <DropdownMenu open={moreOpen} onClose={() => setMoreOpen(false)} anchorRef={moreRef} align="right" keyboard>
            {overflowContent}
          </DropdownMenu>
        </>
      )}
      {model.trailing && (
        <div ref={trailingRef} className="flex flex-shrink-0 items-center gap-2">
          {model.trailing}
        </div>
      )}
    </div>
  );
}
