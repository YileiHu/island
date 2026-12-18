import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Check, Database, Keyboard, LayoutGrid, Palette, RotateCcw, Search, SlidersHorizontal, SquarePen, Wrench } from "lucide-react";
import { useT } from "../i18n";
import { useTheme } from "../theme/ThemeProvider";
import { DEFAULT_THEME_ID } from "../shared/themes";
import { useSettings } from "../lib/settings";
import { scrollBehavior } from "../lib/motion";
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
import { useElementSize } from "./useElementSize";
import Breadcrumbs from "./Breadcrumbs";
import NavItem from "./NavItem";
import { SidebarNavigation, SidebarSectionHeading } from "./Sidebar";
import ConfirmDialog from "./ConfirmDialog";
import { SectionHeader, SettingRow } from "./settings/controls";
import GeneralSection from "./settings/GeneralSection";
import VaultsSection from "./settings/VaultsSection";
import DiarySection from "./settings/DiarySection";
import EditorSection from "./settings/EditorSection";
import AppearanceSection from "./settings/AppearanceSection";
import SearchSection from "./settings/SearchSection";
import ExternalSection from "./settings/ExternalSection";
import ShortcutsSection from "./settings/ShortcutsSection";
import PdfSection from "./settings/PdfSection";
import CanvasSection from "./settings/CanvasSection";

const CATEGORY_KEY = "ui_settings_category";

export default function Settings({ toolbarScope, trailing, target }: SystemPageProps & { target?: SettingsTarget }) {
  const { t, setLang } = useT();
  const { setTheme, setMode } = useTheme();
  const { reset } = useSettings();
  const [measurePane, { width }] = useElementSize<HTMLDivElement>();
  const compact = width < 760;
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
        { key: "canvas", label: t[SETTINGS_LABELS.canvas], icon: LayoutGrid },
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
    <div ref={measurePane} className="mx-auto flex h-full w-full max-w-5xl gap-8">
      {!compact && (
        <nav aria-label={t["nav.settings"]} className="my-8 ml-6 w-40 shrink-0 overflow-y-auto">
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

      <div key={category} className={`motion-fade min-w-0 flex-1 overflow-y-auto py-8 pr-6 [scrollbar-gutter:stable] ${compact ? "pl-6" : ""}`}>
        <div className="mx-auto max-w-3xl">
          {category === "general" && <GeneralSection />}
          {category === "vaults" && (
            <div className="space-y-10">
              <div>
                <SectionHeader title={t["settings.catVaults"]} description={t["settings.vaultsDesc"]} />
                <VaultsSection onSaved={flashSaved} />
              </div>
              <div>
                <SectionHeader title={t["settings.catPdf"]} description={t["settings.pdfDesc"]} />
                <PdfSection />
              </div>
              <div id="settings-diary" className="scroll-mt-8">
                <SectionHeader title={t["settings.catDiary"]} description={t["settings.diaryDesc"]} />
                <DiarySection onSaved={flashSaved} />
              </div>
            </div>
          )}
          {category === "editor" && <EditorSection />}
          {category === "canvas" && <CanvasSection />}
          {category === "appearance" && <AppearanceSection />}
          {category === "search" && <SearchSection />}
          {category === "shortcuts" && <ShortcutsSection />}
          {category === "external" && <ExternalSection onSaved={flashSaved} />}

          {category === "general" && (
            <div className="mt-10 border-t border-line pt-5">
              <SettingRow label={t["settings.reset"]} description={t["settings.resetDesc"]}>
                <Button variant="secondary" size="sm" onClick={() => setConfirmReset(true)}>
                  <RotateCcw size={14} />
                  {t["settings.reset"]}
                </Button>
              </SettingRow>
            </div>
          )}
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
