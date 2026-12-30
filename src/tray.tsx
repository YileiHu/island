import { menuSeparator } from "./lib/menuGroups";
import { useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { House, Plus, NotebookPen, Settings, Power } from "lucide-react";
import { contextMenuClass } from "./components/ContextMenu";
import IslandBrand from "./components/IslandBrand";
import { MenuRows, type MenuItem } from "./components/MenuRows";
import { navigateMenu } from "./components/DropdownMenu";
import { LangProvider, useT } from "./i18n";
import { StandaloneThemeProvider } from "./theme/ThemeProvider";
import type { TrayAction, TrayProgress } from "./shared/models";
import "./index.css";

function TrayMenu({ progress }: { progress: TrayProgress | null }) {
  const { t } = useT();
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!panel.current) return;
    void window.desktop.trayReady(panel.current.getBoundingClientRect().height);
    panel.current.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") void window.desktop.trayAction("dismiss");
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);

  const run = (action: TrayAction) => () => { void window.desktop.trayAction(action); };
  const items: MenuItem[] = [
    menuSeparator,
    { label: t["tray.main"], icon: <House size={15} />, onClick: run("show") },
    { label: t["growth.tasks.new"], icon: <Plus size={15} />, onClick: run("task") },
    { label: t["tray.diary"], icon: <NotebookPen size={15} />, onClick: run("today") },
    menuSeparator,
    { label: t["nav.settings"], icon: <Settings size={15} />, onClick: run("settings") },
    { label: t["tray.quit"], icon: <Power size={15} />, onClick: run("quit") },
  ];
  const dismiss = run("dismiss");
  return (
    <div ref={panel} tabIndex={-1} onKeyDown={navigateMenu}
      className="p-2 focus:outline-none"
      onPointerDown={event => {
        if (event.target === event.currentTarget) dismiss();
      }}>
      <div data-menu-root="" className={contextMenuClass + " [&_[data-menu-option]]:py-1 [&_[data-menu-option]]:px-2"}>
        <div className="flex flex-col gap-1 px-2 py-1.5 select-none">
          <IslandBrand />
          <span className="flex items-baseline justify-between gap-1.5 text-caption text-tertiary">
            {t["tray.tasks"]}
            <span className="tabular-nums text-secondary">{progress ? progress.done + " / " + progress.total : "—"}</span>
          </span>
        </div>
        {/* The main process closes the popup before dispatching each action. */}
        <MenuRows items={items} onClose={() => {}} />
      </div>
    </div>
  );
}

void window.desktop.trayProgress().catch(() => null).then(progress => {
  createRoot(document.getElementById("root")!).render(
    <StandaloneThemeProvider><LangProvider><TrayMenu progress={progress} /></LangProvider></StandaloneThemeProvider>,
  );
});
