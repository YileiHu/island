import { useEffect, useState } from "react";
import { Copy, Search, Minus, Square, X } from "lucide-react";
import { useT } from "../../i18n";
import { SYSTEM_PAGES } from "../../lib/workspace/tabRegistry";
import { makeSystemTab, type SystemPage } from "../../lib/workspace/types";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { useSettings } from "../../lib/settings";
import { shortcutTitle } from "../../lib/useShortcuts";
import Button from "../Button";
import ThemeQuickMenu from "../ThemeQuickMenu";

// Match the 1px rendered stroke of a 16px Lucide tool icon at strokeWidth 1.5.
// Each window glyph has different padding inside its 24-unit viewBox.
const windowStroke = { absoluteStrokeWidth: true, strokeWidth: 1 };

export default function TitleBarActions({ unreadChanges, openSearch }: { unreadChanges: boolean; openSearch: () => void }) {
  const { t } = useT();
  const { values } = useSettings();
  const { openDoc } = useWorkspace();
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    window.desktop.isMaximized().then(setMaximized);
    return window.desktop.onMaximizeChange(setMaximized);
  }, []);

  const maximizeLabel = maximized ? t["window.restore"] : t["window.maximize"];
  return (
    <>
      <div className="flex items-center gap-0.5">
        <Button variant="ghost" size="icon-sm" onClick={openSearch} aria-label={t["global.title"]}
          title={shortcutTitle(t["global.title"], values.shortcuts.globalSearch)}>
          <Search size={16} strokeWidth={1.5} />
        </Button>
        <ThemeQuickMenu />
        {(Object.keys(SYSTEM_PAGES) as SystemPage[]).map(page => {
          const { icon: Icon, title } = SYSTEM_PAGES[page];
          const unread = page === "changelog" && unreadChanges;
          const label = unread ? t["nav.changelogUnread"] : t[title];
          return (
            <Button key={page} variant="ghost" size="icon-sm" className="relative"
              aria-label={label} title={label} onClick={() => openDoc(makeSystemTab(page))}>
              <Icon size={16} strokeWidth={1.5} />
              {unread && <span aria-hidden className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" />}
            </Button>
          );
        })}
      </div>
      <div aria-hidden className="flex w-4 justify-center">
        <span className="h-3.5 w-px bg-line" />
      </div>
      <div className="flex items-center gap-0.5">
        <Button variant="ghost" size="icon-sm" onClick={() => window.desktop.minimizeWindow()}
          title={t["window.minimize"]} aria-label={t["window.minimize"]}>
          <Minus size={17} {...windowStroke} />
        </Button>
        <Button variant="ghost" size="icon-sm" onClick={() => window.desktop.maximizeWindow()}
          title={maximizeLabel} aria-label={maximizeLabel}>
          {maximized ? <Copy size={12} {...windowStroke} /> : <Square size={13} {...windowStroke} />}
        </Button>
        <Button variant="ghost-danger" size="icon-sm" className="[&:not(:hover)]:text-muted"
          onClick={() => window.desktop.closeWindow()}
          title={t["window.close"]} aria-label={t["window.close"]}>
          <X size={18} {...windowStroke} />
        </Button>
      </div>
    </>
  );
}
