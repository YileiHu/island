import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, Database, Keyboard, Palette, RotateCcw, Search, SlidersHorizontal, SquarePen, Wrench } from "lucide-react";
import { useT } from "../i18n";
import { useTheme } from "../theme/ThemeProvider";
import { DEFAULT_THEME_ID } from "../shared/themes";
import { useSettings } from "../lib/settings";
import { scrollBehavior } from "../lib/motion";
import { useSectionEntrance } from "../lib/useSectionEntrance";
import type { SystemPageProps } from "./SystemPane";
import {
  SETTINGS_LABELS,
  type SettingsTarget,
  isSettingsCategory,
  type SettingsCategory,
} from "../lib/settingsNavigation";
import { useToolbarContribution, type ToolbarContribution } from "./toolbar/ToolbarProvider";
import Button from "./Button";
import SelectButton from "./SelectButton";
import { useCompactPane } from "../lib/useCompactPane";
import Breadcrumbs from "./Breadcrumbs";
import NavItem from "./NavItem";
import { SidebarNavigation, SidebarSectionHeading } from "./Sidebar";
import ConfirmDialog from "./ConfirmDialog";
import { SettingRow } from "./settings/controls";
import GeneralSection from "./settings/GeneralSection";
import VaultsSection from "./settings/VaultsSection";
import EditorSection from "./settings/EditorSection";
import AppearanceSection from "./settings/AppearanceSection";
import SearchSection from "./settings/SearchSection";
import ExternalSection from "./settings/ExternalSection";
import ShortcutsSection from "./settings/ShortcutsSection";

const CATEGORY_KEY = "ui_settings_category";

export default function Settings({ toolbarScope, trailing, target, visible }: SystemPageProps & { target?: SettingsTarget; visible: boolean }) {
  const { t, setLang } = useT();
  const { setTheme, setMode } = useTheme();
  const { reset } = useSettings();
  const [measurePane, compact] = useCompactPane();
  const [category, setCategory] = useState<SettingsCategory>(() => {
    if (target) return target.category;
    try {
      const saved = localStorage.getItem(CATEGORY_KEY);
      return isSettingsCategory(saved) ? saved : "general";
    } catch {
      return "general";
    }
  });
  const [saveCount, setSaveCount] = useState(0);
  const saved = saveCount > 0;
  const [confirmReset, setConfirmReset] = useState(false);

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

  // A fresh target can address an already open tab, including the same
  // category twice. Plain tab activation must not replay the jump.
  useLayoutEffect(() => {
    if (!target) return;
    setCategory(target.category);
    const anchor = target.anchor;
    if (!anchor) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(anchor)?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);

  const handleReset = async () => {
    await reset();
    setTheme(DEFAULT_THEME_ID);
    setMode("dark");
    setLang("zh");
    flashSaved();
  };

  const groups = useMemo<{
    title: string;
    items: { key: SettingsCategory; label: string; icon: typeof Database }[];
  }[]>(() => [
    {
      title: t["settings.groupPersonal"],
      items: [
        { key: "general", label: t[SETTINGS_LABELS.general], icon: SlidersHorizontal },
        { key: "appearance", label: t[SETTINGS_LABELS.appearance], icon: Palette },
      ],
    },
    {
      title: t["settings.groupWorkspace"],
      items: [
        { key: "vaults", label: t[SETTINGS_LABELS.vaults], icon: Database },
        { key: "editor", label: t[SETTINGS_LABELS.editor], icon: SquarePen },
        { key: "search", label: t[SETTINGS_LABELS.search], icon: Search },
      ],
    },
    {
      title: t["settings.groupTools"],
      items: [
        { key: "shortcuts", label: t[SETTINGS_LABELS.shortcuts], icon: Keyboard },
        { key: "external", label: t[SETTINGS_LABELS.external], icon: Wrench },
      ],
    },
  ], [t]);
  const pane = useSectionEntrance(visible, groups.flatMap(group => group.items).findIndex(item => item.key === category));
  const scrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [category]);
  const toolbar = useMemo<ToolbarContribution>(() => ({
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
          onChange={value => { if (isSettingsCategory(value)) setCategory(value); }}
        />
      </>
    ) : (
      <Breadcrumbs
        parents={[{ label: t["nav.settings"], onClick: () => setCategory("general") }]}
        current={t[SETTINGS_LABELS[category]]}
      />
    ),
    subtitle: saved && (
      <span role="status" className="motion-fade flex items-center gap-1 whitespace-nowrap text-caption text-success">
        <Check size={14} aria-hidden />{t["settings.saved"]}
      </span>
    ),
    trailing,
  }), [compact, category, groups, saved, trailing, t]);

  useToolbarContribution(toolbarScope, toolbar);

  return (
    <div ref={measurePane} className="h-full w-full">
      <div ref={scrollRef} className="h-full overflow-y-auto [scrollbar-gutter:stable]">
        <div className={`mx-auto flex min-h-full w-full max-w-5xl gap-8 py-8 ${compact ? "px-6" : ""}`}>
          {!compact && (
            <nav aria-label={t["nav.settings"]}
              className="sticky top-8 ml-6 max-h-[calc(100vh-8rem)] w-40 shrink-0 self-start overflow-y-auto">
              <SidebarNavigation className="grid gap-3">
                {groups.map(({ title, items }) => (
                  <div key={title} role="group" aria-label={title} className="grid min-w-0 gap-1">
                    <SidebarSectionHeading label={title} />
                    {items.map(({ key, label, icon: Icon }) => (
                      <NavItem
                        key={key}
                        onClick={() => setCategory(key)}
                        active={category === key}
                        leading={<Icon size={16} />}
                        label={label}
                      />
                    ))}
                  </div>
                ))}
              </SidebarNavigation>
            </nav>
          )}

          <div ref={pane} key={category} className={`min-w-0 flex-1 ${compact ? "" : "pr-6"}`}>
            <div className="mx-auto max-w-3xl">
              {category === "general" && <GeneralSection />}
              {category === "vaults" && (
                <VaultsSection visible={visible} onSaved={flashSaved} />
              )}
              {category === "editor" && <EditorSection />}
              {category === "appearance" && <AppearanceSection />}
              {category === "search" && <SearchSection />}
              {category === "shortcuts" && <ShortcutsSection />}
              {category === "external" && <ExternalSection onSaved={flashSaved} />}

              {category === "general" && (
                <div className="mt-10 border-t border-line pt-5">
                  <SettingRow label={t["settings.reset"]} description={t["settings.resetDesc"]}>
                    <Button variant="soft" size="sm" onClick={() => setConfirmReset(true)}>
                      <RotateCcw size={14} />
                      {t["settings.reset"]}
                    </Button>
                  </SettingRow>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmReset}
        title={t["settings.reset"]}
        message={t["settings.resetConfirm"]}
        confirmLabel={t["settings.reset"]}
        variant="default"
        onConfirm={handleReset}
        onClose={() => setConfirmReset(false)}
      />
    </div>
  );
}
