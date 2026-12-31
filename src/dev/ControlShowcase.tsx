// Standalone browser entry. The production rollup inputs are index.html and tray.html.
import { Component, StrictMode, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  BookOpen, CalendarDays, Check, ChevronDown, CircleAlert, GalleryHorizontal, Layers, LayoutGrid,
  ListChecks, Loader, Moon, MousePointer2, PanelLeft, PanelTop, Pencil, Search as SearchIcon, Settings2, SlidersHorizontal,
  Sun, Tags, TextCursorInput, Type, Waves,
} from "lucide-react";
import { LangProvider, langOptions, useT } from "../i18n";
import { StandaloneThemeProvider, useTheme } from "../theme/ThemeProvider";
import { themes } from "../shared/themes";
import type { DecorationLevel } from "../shared/models";
import { searchTerms } from "../shared/search";
import { toggleSidebarCollapsed, useSidebarCollapsed } from "../lib/sidebarState";
import { startupPreferences } from "../lib/settings";
import { ContextMenuProvider, useContextMenu } from "../lib/useContextMenu";
import { ToastProvider, useToast } from "../lib/toast";
import Badge from "../components/Badge";
import Button from "../components/Button";
import CollapsibleSidebar from "../components/CollapsibleSidebar";
import { DropdownMenu, DropdownMenuItem, DropdownMenuDivider } from "../components/DropdownMenu";
import EmptyState from "../components/EmptyState";
import IslandBrand from "../components/IslandBrand";
import IndexedPage from "../components/IndexedPage";
import NavItem from "../components/NavItem";
import SearchInput from "../components/SearchInput";
import SegmentedToggle from "../components/SegmentedToggle";
import SelectButton from "../components/SelectButton";
import { SidebarNavigation, SidebarSectionHeading } from "../components/Sidebar";
import ThemePickerButton from "../components/ThemePickerButton";
import TooltipLayer from "../components/TooltipLayer";
import desk from "../components/Desk.module.css";
import { Badges, Buttons, Choices, Dates, Inputs, Settings, Typography } from "./BasicsPreview";
import { Cards, Lists, Media, Navigation, Search } from "./PatternsPreview";
import { Dialogs, Feedback, Motion } from "./FeedbackPreview";
import LoadingPreview from "./LoadingPreview";
import { Line, Sample, useCopy } from "./ShowcaseKit";
import "../index.css";

function Overlays() {
  const { copy, t } = useCopy();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const { onContextMenu } = useContextMenu();
  const toast = useToast();
  const items = [
    { label: copy.open, icon: <BookOpen size={14} />, onClick: () => toast(copy.sample) },
    { label: t["menu.rename"], icon: <Pencil size={14} />, onClick: () => toast(t["menu.rename"]) },
    { label: copy.remove, danger: true, onClick: () => toast(copy.removed) },
  ];
  return <>
    <Sample name="DropdownMenu · ContextMenu · MenuRows">
      <Line>
        <Button variant="secondary" size="sm" ref={anchor} aria-expanded={open} aria-haspopup="menu"
          onClick={() => setOpen(!open)}>DropdownMenu <ChevronDown size={14} /></Button>
        <DropdownMenu open={open} onClose={() => setOpen(false)} anchorRef={anchor} keyboard>
          {items.slice(0, 2).map((item, i) => <DropdownMenuItem key={item.label} active={i === 0}
            onClick={() => { item.onClick(); setOpen(false); }}>{item.label}</DropdownMenuItem>)}
          <DropdownMenuDivider />
          <DropdownMenuItem danger onClick={() => { items[2].onClick(); setOpen(false); }}>{copy.remove}</DropdownMenuItem>
        </DropdownMenu>
        <div className="min-w-0 flex-auto rounded-control bg-base px-4 py-5 text-center text-caption text-tertiary"
          onContextMenu={event => onContextMenu(event, items)}>{copy.rightClick}</div>
      </Line>
    </Sample>
    <Dialogs />
  </>;
}

class ShowcaseErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ControlShowcase crashed", error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <pre className="m-6 whitespace-pre-wrap rounded-card border border-danger/40 bg-danger/10 p-4 text-caption text-danger">
          {`ControlShowcase crashed:\n${this.state.error.stack ?? this.state.error.message}`}
        </pre>
      );
    }
    return this.props.children;
  }
}


// IDs double as stable deep links. Include nested primitives so searching for
// a component name also finds its real host (e.g. ScrollFade in Modal).
const sections = [
  { group: "basics", id: "buttons", icon: MousePointer2, view: Buttons, names: "Button ghost primary secondary plain soft danger icon-xs icon-sm" },
  { group: "basics", id: "badges", icon: Tags, view: Badges, names: "Badge GlowBadge CollectionLabel GrowthDomainBadge GrowthGradeMark GrowthRankBadge" },
  { group: "basics", id: "type", icon: Type, view: Typography, names: "DisplayTitle DiamondRule ChapterMark Tailwind" },
  { group: "forms", id: "inputs", icon: TextCursorInput, view: Inputs, names: "Input PasswordInput Textarea SearchInput NumericInput NumberInput TagInput MarkdownEditorField" },
  { group: "forms", id: "choices", icon: SlidersHorizontal, view: Choices, names: "SelectButton SegmentedToggle ChipTabs CollectionField CollectionMarker ColorSwatchPicker CollectionIconPicker CollectionIconGrid ReceiverKeys" },
  { group: "forms", id: "dates", icon: CalendarDays, view: Dates, names: "DateField CalendarPopover DateCalendar PageControls MonthJump" },
  { group: "forms", id: "settings", icon: Settings2, view: Settings, names: "SettingRow SettingBlock LocationRow LocationPath PathValue FolderPathField SectionHeader Toggle Select TextField Slider ThemeOptions ThemePickerButton" },
  { group: "structure", id: "lists", icon: ListChecks, view: Lists, names: "ItemRow SelectModeButton SelectionCheck BatchActionBar useMultiSelect" },
  { group: "structure", id: "cards", icon: LayoutGrid, view: Cards, names: "SectionHeading SectionAddButton SectionCard EmptyState DashedCard DragPreview" },
  { group: "structure", id: "navigation", icon: PanelTop, view: Navigation, names: "TabStrip SortableList Breadcrumbs ToolbarControls ToolbarGroup ToolbarSortMenu ToolbarCreateButton ToolbarEditButton ToolbarSplitButton Sidebar SidebarNavigation SidebarSectionHeading NavItem IslandBrand IndexedPage CollapsibleSidebar ResizeHandle" },
  { group: "structure", id: "search", icon: SearchIcon, view: Search, names: "SearchReceiver ReceiverEmpty SearchResultRow SearchHighlight useSearchNavigation" },
  { group: "structure", id: "media", icon: GalleryHorizontal, view: Media, names: "ImageGallery ImageViewer MediaViewerStage image-tile CoverSelection" },
  { group: "response", id: "overlays", icon: Layers, view: Overlays, names: "Modal ScrollFade ConfirmDialog PromptModal RenameModal RenameButton ContextMenu DropdownMenu MenuRows PropertyShell PropertyPath ObjectFacts ObjectFieldGrid" },
  { group: "response", id: "feedback", icon: CircleAlert, view: Feedback, names: "Toast TooltipLayer DataIssueDetails DataIssueIndicator IssueHint IssueDot IssueFilePlaceholder RetryNotice WindowNotice IslandHorizon" },
  { group: "response", id: "loading", icon: Loader, view: LoadingPreview, names: "TideLoader Tide LoadingArtwork LoadingSurface LoadingFade PendingContent SaveStatus Skeleton SkeletonRows Spinner RefreshBar ImportProgress SplashScreen" },
  { group: "response", id: "motion", icon: Waves, view: Motion, names: "Collapse FlipList motion-fade" },
] as const;
const groups = [...new Set(sections.map(item => item.group))];
function currentSection() {
  return sections.find(item => item.id === location.hash.slice(1)) ?? sections[0];
}

type AppearanceProps = { decoration: DecorationLevel; setDecoration: (level: DecorationLevel) => void };

function Appearance({ decoration, setDecoration }: AppearanceProps) {
  const { resolvedMode, setMode, themeId, setTheme, pinned } = useTheme();
  const { t, lang, setLang } = useT();
  const { copy } = useCopy();
  const ModeIcon = resolvedMode === "dark" ? Sun : Moon;
  return <div className="flex flex-wrap items-center gap-1.5">
    <SelectButton variant="pill" keyboard className="hidden w-36 sm:inline-flex" ariaLabel={t["settings.themeGrid"]} value={themeId} onChange={setTheme}
      options={themes.map(theme => ({ value: theme.id, label: lang === "en" ? theme.nameEn : theme.name }))} />
    <SelectButton variant="pill" keyboard className="w-28" ariaLabel={t["settings.decoration"]} value={decoration}
      options={[
        { value: "off", label: t["settings.motionOff"] }, { value: "soft", label: t["settings.decorationSoft"] },
        { value: "standard", label: t["settings.decorationStandard"] },
      ]} onChange={value => setDecoration(value as DecorationLevel)} />
    <ThemePickerButton />
    <Button variant="ghost" size="icon-sm" title={pinned ? copy.pinned : copy.mode} disabled={pinned}
      onClick={() => setMode(resolvedMode === "dark" ? "light" : "dark")}><ModeIcon size={16} /></Button>
    <SegmentedToggle value={lang} options={langOptions} onChange={setLang} />
  </div>;
}

function Showcase(appearance: AppearanceProps) {
  const { copy, lang, t } = useCopy();
  const [section, setSection] = useState(currentSection);
  const [query, setQuery] = useState("");
  const collapsed = useSidebarCollapsed();
  const main = useRef<HTMLElement>(null);
  const terms = searchTerms(query);
  const matches = sections.filter(item => {
    const text = [item.id, item.names, copy[item.group], copy[item.id]].join(" ").toLowerCase();
    return terms.every(term => text.includes(term));
  });
  useEffect(() => {
    const change = () => { setSection(currentSection()); setQuery(""); };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = `${copy[section.id]} · Island Showcase`;
  }, [section, lang, copy]);
  useEffect(() => {
    main.current?.focus({ preventScroll: true });
  }, [section]);
  function navigate(id: string) {
    setQuery("");
    location.hash = id;
    main.current?.focus({ preventScroll: true });
  }
  const View = section.view;
  const Icon = section.icon;
  return (
    <div className={`${desk.materials} flex h-dvh flex-col bg-base text-primary`}>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="hidden md:block">
            <Button size="icon-sm" variant="ghost" title={t[collapsed ? "collections.expandSidebar" : "collections.collapseSidebar"]}
              aria-expanded={!collapsed} onClick={toggleSidebarCollapsed}><PanelLeft size={16} /></Button>
          </div>
          <IslandBrand />
          <span className="text-control text-tertiary">Showcase</span>
          <Badge variant="outline">{copy.catalog}</Badge>
        </div>
        <Appearance {...appearance} />
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="hidden md:block">
          <CollapsibleSidebar>
            <nav aria-label={copy.catalog} className="flex min-h-0 flex-1 flex-col">
              <SearchInput wrapperClassName="m-4" type="search" value={query} onChange={setQuery} placeholder={copy.filter}
                aria-label={copy.filter} onKeyDown={event => {
                  if (!event.nativeEvent.isComposing && event.key === "Enter" && matches.length) navigate(matches[0].id);
                  if (event.key === "Escape") setQuery("");
                }} />
              <SidebarNavigation className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-6">
                {groups.map(group => {
                  const items = matches.filter(item => item.group === group);
                  return items.length > 0 && <div key={group}>
                    <SidebarSectionHeading label={copy[group]} />
                    {items.map(item => {
                      const match = terms.length ? item.names.split(" ").find(name => terms.some(term => name.toLowerCase().includes(term))) : null;
                      return <NavItem key={item.id} label={copy[item.id]} active={section.id === item.id}
                        leading={<item.icon size={15} />} onClick={() => navigate(item.id)}
                        footer={match && <code className="ml-6 block truncate text-meta text-tertiary">{match}</code>} />;
                    })}
                  </div>;
                })}
                {!matches.length && <EmptyState size="card" text={t["global.empty"]} />}
              </SidebarNavigation>
            </nav>
          </CollapsibleSidebar>
        </div>
        <div className="border-b border-line px-4 py-2 md:hidden">
          <SelectButton className="w-full" keyboard ariaLabel={copy.catalog} value={section.id} onChange={navigate}
            groups={groups.map(group => ({ label: copy[group], options: sections.filter(item => item.group === group)
              .map(item => ({ value: item.id, label: copy[item.id], icon: <item.icon size={14} /> })) }))} />
        </div>
        <main ref={main} tabIndex={-1} key={section.id} className="min-h-0 min-w-0 flex-1 outline-none">
          <IndexedPage navLabel={copy.catalog} pageClassName="max-w-6xl">
            <div className="space-y-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="flex items-center gap-3 text-section font-semibold">
                  <Icon size={21} className="text-[var(--accent-text)]" />{copy[section.id]}
                </h1>
                <span className="flex items-center gap-1.5 text-caption text-tertiary"><Check size={13} />{copy.local}</span>
              </div>
              <ShowcaseErrorBoundary><View key={lang} /></ShowcaseErrorBoundary>
            </div>
          </IndexedPage>
        </main>
      </div>
    </div>
  );
}

function GalleryRoot() {
  const [decoration, setDecoration] = useState(() => startupPreferences().background_decoration);
  return (
    <StandaloneThemeProvider decoration={decoration}>
      <LangProvider>
        <TooltipLayer />
        <ToastProvider>
          <ContextMenuProvider>
            <Showcase decoration={decoration} setDecoration={setDecoration} />
          </ContextMenuProvider>
        </ToastProvider>
      </LangProvider>
    </StandaloneThemeProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ShowcaseErrorBoundary>
      <GalleryRoot />
    </ShowcaseErrorBoundary>
  </StrictMode>,
);
