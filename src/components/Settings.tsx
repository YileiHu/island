import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BookOpen, CalendarDays, Check, Database, Keyboard, Palette, RotateCcw, Search, SlidersHorizontal, SquarePen, Wrench } from "lucide-react";
import { useT } from "../i18n";
import { useToast } from "../lib/toast";
import { useSettings } from "../lib/settings";
import { scrollBehavior } from "../lib/motion";
import { useSectionEntrance } from "../lib/useSectionEntrance";
import type { SystemPageProps } from "./SystemPane";
import {
  SETTINGS_CATEGORIES, SETTINGS_GROUPS, SETTINGS_LABELS,
  pageSettings, searchSettings,
  type SettingsTarget,
  isSettingsCategory,
  type SettingsCategory,
} from "../lib/settingsNavigation";
import { useToolbarContribution, type ToolbarContribution } from "./toolbar/ToolbarProvider";
import Button from "./Button";
import SelectButton from "./SelectButton";
import IndexedPage from "./IndexedPage";
import Breadcrumbs from "./Breadcrumbs";
import NavItem from "./NavItem";
import { SidebarSectionHeading } from "./Sidebar";
import ConfirmDialog from "./ConfirmDialog";
import { SettingRow } from "./settings/controls";
import SearchInput from "./SearchInput";
import SearchResultRow from "./SearchResultRow";
import { useSearchNavigation } from "../lib/useSearchNavigation";
import { searchTerms } from "../shared/search";
import EmptyState from "./EmptyState";
import JournalSection from "./settings/JournalSection";
import ReadingSection from "./settings/ReadingSection";
import GeneralSection from "./settings/GeneralSection";
import VaultsSection from "./settings/VaultsSection";
import EditorSection from "./settings/EditorSection";
import AppearanceSection from "./settings/AppearanceSection";
import SearchSection from "./settings/SearchSection";
import ExternalSection from "./settings/ExternalSection";
import ShortcutsSection from "./settings/ShortcutsSection";

const CATEGORY_KEY = "ui_settings_category";
const icons = {
  general: SlidersHorizontal, appearance: Palette, shortcuts: Keyboard,
  editor: SquarePen, search: Search, reading: BookOpen, journal: CalendarDays,
  vaults: Database, external: Wrench,
} satisfies Record<SettingsCategory, typeof Database>;

function resolveTarget(target: SettingsTarget): SettingsTarget {
  // Older links addressed the diary inside Data management.
  return target.anchor === "settings-diary" ? { ...target, category: "journal" } : target;
}

export default function Settings({ toolbarScope, trailing, target, compact, visible }: SystemPageProps & { target?: SettingsTarget }) {
  const { t, setLang } = useT();
  const toast = useToast();
  const { reset } = useSettings();
  const [category, setCategory] = useState<SettingsCategory>(() => {
    if (target) return resolveTarget(target).category;
    try {
      const saved = localStorage.getItem(CATEGORY_KEY);
      return isSettingsCategory(saved) ? saved : "general";
    } catch {
      return "general";
    }
  });
  const [saveCount, setSaveCount] = useState(0);
  const saved = saveCount > 0;
  const [confirmReset, setConfirmReset] = useState<"page" | "all" | null>(null);
  const [query, setQuery] = useState("");
  const [jump, setJump] = useState<SettingsTarget | null>(null);
  const searching = !!query.trim();
  const results = useMemo(() => searching ? searchSettings(query, t) : [], [query, searching, t]);
  const pane = useSectionEntrance(visible, SETTINGS_CATEGORIES.indexOf(category));
  const scrollRef = useRef<HTMLDivElement>(null);

  const navigate = useCallback((next: SettingsTarget) => {
    const destination = resolveTarget(next);
    setQuery("");
    setCategory(destination.category);
    setJump({ ...destination });
  }, []);

  useEffect(() => {
    try { localStorage.setItem(CATEGORY_KEY, category); } catch { /* ignore */ }
  }, [category]);

  useEffect(() => {
    if (!saveCount) return;
    const timer = setTimeout(() => setSaveCount(0), 2000);
    return () => clearTimeout(timer);
  }, [saveCount]);

  const flashSaved = useCallback(() => setSaveCount((count) => count + 1), []);

  useEffect(() => {
    const handler = () => flashSaved();
    window.addEventListener("settings-saved", handler);
    return () => window.removeEventListener("settings-saved", handler);
  }, [flashSaved]);

  // Activating the tab alone must not replay its last targeted jump.
  useLayoutEffect(() => {
    if (target) navigate(target);
  }, [target, navigate]);

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [category, searching]);

  useLayoutEffect(() => {
    if (!visible || !jump || searching || jump.category !== category || !pane.current) return;
    const root = pane.current;
    const anchor = jump.anchor;
    if (!anchor) {
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      setJump(null);
      return;
    }
    let highlighted: HTMLElement | null = null;
    let timer: number;
    const show = (node: HTMLElement) => {
      observer.disconnect();
      window.clearTimeout(timer);
      highlighted = node;
      node.classList.add("bg-[var(--accent-muted)]", "rounded-control");
      const height = scrollRef.current?.clientHeight ?? root.clientHeight;
      node.scrollIntoView({ behavior: scrollBehavior(), block: node.offsetHeight > height ? "start" : "center" });
      timer = window.setTimeout(() => setJump(null), 1800);
    };
    const locate = () => {
      const row = root.querySelector<HTMLElement>("#" + CSS.escape(anchor));
      if (row) show(row);
    };
    // Some diary controls are mounted only after the lock status is known.
    const observer = new MutationObserver(locate);
    observer.observe(root, { childList: true, subtree: true });
    timer = window.setTimeout(() => {
      const fallback = category === "journal" && root.querySelector<HTMLElement>("#settings-diary");
      if (fallback) show(fallback);
      else setJump(null);
    }, 800);
    const frame = requestAnimationFrame(locate);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.clearTimeout(timer);
      highlighted?.classList.remove("bg-[var(--accent-muted)]", "rounded-control");
    };
  }, [category, visible, jump, searching, pane]);

  const handleReset = async () => {
    try {
      await reset(confirmReset === "page" ? pageSettings(category) : undefined);
      if (confirmReset === "all" || category === "general") setLang("zh");
      flashSaved();
    } catch (error) {
      toast(t["common.saveFailed"], "error");
      throw error;
    }
  };

  const groups = useMemo(() => SETTINGS_GROUPS.map(group => ({
    title: t[group.title],
    items: group.items.map(key => ({ key, label: t[SETTINGS_LABELS[key]], icon: icons[key] })),
  })), [t]);

  const settingsRoot = useMemo(() => ({
    label: t["nav.settings"], onClick: () => navigate({ category: "general" }),
  }), [t, navigate]);
  const toolbar = useMemo<ToolbarContribution>(() => ({
    parent: category !== "general" || searching ? settingsRoot : undefined,
    title: compact ? (
      <>
        <h1 className="min-w-0 truncate">{t["nav.settings"]}</h1>
        <SelectButton
          variant="pill" className="w-40 shrink-0" keyboard
          value={category} ariaLabel={t["nav.settings"]}
          groups={groups.map(({ title, items }) => ({
            label: title,
            options: items.map(({ key, label, icon: Icon }) => ({ value: key, label, icon: <Icon size={14} /> })),
          }))}
          onChange={value => { if (isSettingsCategory(value)) navigate({ category: value }); }}
        />
      </>
    ) : (
      <Breadcrumbs
        parents={[settingsRoot]}
        current={t[SETTINGS_LABELS[category]]}
      />
    ),
    subtitle: saved && (
      <span role="status" className="motion-fade flex items-center gap-1 whitespace-nowrap text-caption text-success">
        <Check size={14} aria-hidden />{t["settings.saved"]}
      </span>
    ),
    trailing,
  }), [compact, category, groups, saved, trailing, t, navigate, settingsRoot, searching]);

  useToolbarContribution(toolbarScope, toolbar);

  const listId = useId();
  const prefix = listId + "-setting-";
  const terms = useMemo(() => searchTerms(query), [query]);
  const selection = useSearchNavigation(results, prefix, [], null, () => {}, row => navigate(row.target));
  const search = (
    <SearchInput value={query} type="search" maxLength={128} role="combobox"
      aria-controls={searching ? listId : undefined} aria-expanded={searching}
      aria-activedescendant={selection.activeId}
      aria-label={t["settings.find"]} placeholder={t["settings.find"]}
      onChange={value => { setJump(null); setQuery(value); selection.reset(); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape" && query) {
          event.preventDefault();
          event.stopPropagation();
          setQuery("");
        } else if (searching && event.key !== "Tab") {
          selection.onKeyDown(event);
        }
      }} />
  );
  const navigation = !compact && <>
    {search}
    {groups.map(({ title, items }) => (
      <div key={title} role="group" aria-label={title} className="grid min-w-0 gap-1">
        <SidebarSectionHeading label={title} />
        {items.map(({ key, label, icon: Icon }) => (
          <NavItem
            key={key}
            onClick={() => navigate({ category: key })}
            active={!searching && category === key}
            leading={<Icon size={16} />}
            label={label}
          />
        ))}
      </div>
    ))}
  </>;

  const resetTitle = t[confirmReset === "page" ? "settings.resetPage" : "settings.reset"];
  return (
    <IndexedPage
      scrollRef={scrollRef}
      navLabel={t["nav.settings"]}
      navigation={navigation}
      pageClassName="max-w-[1100px]"
    >
      {compact && <div className="mx-auto mb-5 max-w-3xl">{search}</div>}
      {searching && (
        <section id={listId} role="listbox" aria-label={t["settings.find"]} className="mx-auto max-w-3xl">
          {results.length === 0 ? <EmptyState size="card" text={t["global.empty"]} /> :
            results.map(({ key, title, detail, target }, i) => (
              <SearchResultRow key={key} id={prefix + i} title={title} detail={detail}
                icon={icons[target.category]} terms={terms} active={selection.index === i}
                onSelect={() => navigate(target)} />
            ))}
        </section>
      )}
      <div ref={pane} key={category} hidden={searching} className="mx-auto max-w-3xl">
        {category === "general" && <GeneralSection />}
        {category === "vaults" && <VaultsSection visible={visible} onSaved={flashSaved} />}
        {category === "editor" && <EditorSection />}
        {category === "appearance" && <AppearanceSection />}
        {category === "search" && <SearchSection />}
        {category === "shortcuts" && <ShortcutsSection />}
        {category === "reading" && <ReadingSection />}
        {category === "journal" && <JournalSection onSaved={flashSaved} />}
        {category === "external" && <ExternalSection />}

        {category !== "vaults" && (
          <div className="mt-8">
            <SettingRow label={t["settings.resetPage"]} description={t["settings.resetPageDesc"]}>
              <Button variant="soft" size="sm" onClick={() => setConfirmReset("page")}>
                <RotateCcw size={14} />{t["settings.resetPage"]}
              </Button>
            </SettingRow>
          </div>
        )}

        {category === "general" && (
          <div className="mt-8 border-t border-[color:var(--stroke-default)] pt-4">
            <SettingRow anchor="reset" label={t["settings.reset"]} description={t["settings.resetDesc"]}>
              <Button variant="soft" size="sm" onClick={() => setConfirmReset("all")}>
                <RotateCcw size={14} />
                {t["settings.reset"]}
              </Button>
            </SettingRow>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmReset !== null}
        title={resetTitle}
        message={confirmReset === "page"
          ? t["settings.resetPageConfirm"].replace("{page}", t[SETTINGS_LABELS[category]])
          : t["settings.resetConfirm"]}
        confirmLabel={resetTitle}
        variant="default"
        onConfirm={handleReset}
        onClose={() => setConfirmReset(null)}
      />
    </IndexedPage>
  );
}
