import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Database, Keyboard, LayoutGrid, Palette, PartyPopper, RotateCcw, Search, SlidersHorizontal, SquarePen, Wrench } from "lucide-react";
import { useT } from "../i18n";
import { useTheme } from "../theme/ThemeProvider";
import { DEFAULT_THEME_ID } from "../shared/themes";
import { useSettings } from "../lib/settings";
import { scrollBehavior } from "../lib/motion";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import {
  SETTINGS_OPEN_EVENT,
  isSettingsCategory,
  type SettingsCategory,
} from "../lib/settingsNavigation";
import { useToolbarContribution, type ToolbarContribution } from "./toolbar/ToolbarProvider";
import Button from "./Button";
import CollapsibleSidebar from "./CollapsibleSidebar";
import { ModuleSidebar } from "./AppSidebarSlot";
import Breadcrumbs from "./Breadcrumbs";
import NavItem from "./NavItem";
import { SidebarNavigation } from "./Sidebar";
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
import type { VaultEntry } from "../types";

const CATEGORY_KEY = "ui_settings_category";

export default function Settings({ active, vaults }: { active: boolean; vaults: VaultEntry[] }) {
  const { t, setLang } = useT();
  const { setTheme, setMode } = useTheme();
  const { reset } = useSettings();
  const { showModule } = useWorkspace();
  const [category, setCategory] = useState<SettingsCategory>(() => {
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

  // Other modules (growth empty states) can jump straight to a category and
  // scroll to a specific block inside it.
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ category?: unknown; anchor?: unknown }>).detail;
      if (!isSettingsCategory(detail?.category)) return;
      setCategory(detail.category);
      showModule("settings");
      if (typeof detail.anchor === "string" && detail.anchor) {
        requestAnimationFrame(() => {
          document.getElementById(detail.anchor as string)?.scrollIntoView({
            behavior: scrollBehavior(),
            block: "start",
          });
        });
      }
    };
    window.addEventListener(SETTINGS_OPEN_EVENT, handler);
    return () => window.removeEventListener(SETTINGS_OPEN_EVENT, handler);
  }, [showModule]);

  const handleReset = async () => {
    await reset();
    setTheme(DEFAULT_THEME_ID);
    setMode("dark");
    setLang("zh");
    flashSaved();
  };

  const groups: {
    title: string;
    items: { key: SettingsCategory; label: string; icon: typeof Database }[];
  }[] = [
    {
      title: t["settings.groupPersonal"],
      items: [
        { key: "general", label: t["settings.catGeneral"], icon: SlidersHorizontal },
        { key: "appearance", label: t["settings.catAppearance"], icon: Palette },
      ],
    },
    {
      title: t["settings.groupWorkspace"],
      items: [
        { key: "vaults", label: t["settings.catLibrary"], icon: Database },
        { key: "editor", label: t["settings.catEditor"], icon: SquarePen },
        { key: "canvas", label: t["settings.catCanvas"], icon: LayoutGrid },
        { key: "search", label: t["settings.catSearch"], icon: Search },
      ],
    },
    {
      title: t["settings.groupTools"],
      items: [
        { key: "shortcuts", label: t["settings.catShortcuts"], icon: Keyboard },
        { key: "external", label: t["settings.catExternal"], icon: Wrench },
      ],
    },
  ];
  const label = groups.flatMap((group) => group.items).find((entry) => entry.key === category)?.label;
  const toolbar = useMemo<ToolbarContribution>(() => ({
    title: (
      <Breadcrumbs
        parents={[{ label: t["nav.settings"], onClick: () => setCategory("general") }]}
        current={label ?? t["settings.catGeneral"]}
      />
    ),
    subtitle: saved && (
      <span role="status" className="flex items-center gap-1 whitespace-nowrap text-caption text-success">
        <Check size={14} aria-hidden />{t["settings.saved"]}
      </span>
    ),
    trailing: (
      <Button variant="ghost" size="sm" onClick={() => showModule("changelog")}>
        <PartyPopper size={15} />
        {t["changelog.title"]}
      </Button>
    ),
  }), [label, saved, showModule, t]);

  useToolbarContribution("module:settings", toolbar);

  return (
    <div className="h-full flex">
      <ModuleSidebar active={active}>
        <CollapsibleSidebar>
          <nav aria-label={t["nav.settings"]}>
            <SidebarNavigation className="grid gap-5 pt-2">
              {groups.map(({ title, items }) => (
                <div key={title} role="group" aria-label={title} className="grid min-w-0 gap-1">
                  <h2 className="px-3 pb-1 text-caption font-medium text-tertiary">{title}</h2>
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
        </CollapsibleSidebar>
      </ModuleSidebar>

      <div key={category} className="min-w-0 flex-1 overflow-y-auto px-[clamp(16px,3%,44px)] py-8 [scrollbar-gutter:stable]">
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
