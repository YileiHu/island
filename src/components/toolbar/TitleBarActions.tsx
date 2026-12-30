import { Copy, Search, Minus, Square, X } from "lucide-react";
import { useT } from "../../i18n";
import { SYSTEM_PAGES } from "../../lib/workspace/tabRegistry";
import { makeSystemTab, type SystemPage } from "../../lib/workspace/types";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { useSettings } from "../../lib/settings";
import { shortcutTitle } from "../../lib/useShortcuts";
import { formatShortcut } from "../../shared/shortcuts";
import Button from "../Button";
import ThemePickerButton from "../ThemePickerButton";
import { ToolbarGroup } from "../ToolbarControls";

// Window glyphs use a constant stroke despite their different viewBox padding.
const windowStroke = { absoluteStrokeWidth: true, strokeWidth: 1 };

export default function TitleBarActions({ maximized, unreadChanges, openSearch }: { maximized: boolean; unreadChanges: boolean; openSearch: () => void }) {
  const { t } = useT();
  const { values } = useSettings();
  const { openDoc, state } = useWorkspace();
  const searchKeys = formatShortcut(values.shortcuts.globalSearch).join("+");
  const maximizeLabel = maximized ? t["window.restore"] : t["window.maximize"];
  return (
    <>
      <Button variant="ghost" size="xs" data-global-search="" className="h-8 !px-2" onClick={openSearch}
        aria-label={t["global.title"]} title={shortcutTitle(t["global.title"], searchKeys)} aria-haspopup="dialog">
        <Search size={16} strokeWidth={1.75} />
        <span className="ml-1 flex-1 whitespace-nowrap text-left font-medium">{t["global.title"]}</span>
        <kbd className="surface-raised ml-3 max-w-28 truncate rounded-chip border border-[var(--inset-border)] px-1.5 py-0.5 font-sans text-meta tabular-nums text-secondary">{searchKeys}</kbd>
      </Button>
      <ToolbarGroup>
        <ThemePickerButton />
        {(Object.keys(SYSTEM_PAGES) as SystemPage[]).map(page => {
          const { icon: Icon, title } = SYSTEM_PAGES[page];
          const tab = makeSystemTab(page);
          const current = state.activeId === tab.id;
          const unread = page === "changelog" && unreadChanges;
          const label = unread ? t["nav.changelogUnread"] : t[title];
          return (
            <Button key={page} variant="ghost" size="icon-sm" className="relative"
              aria-label={label} title={label} active={current} aria-current={current ? "page" : undefined} onClick={() => openDoc(tab)}>
              <Icon size={16} strokeWidth={1.75} />
              {unread && <span data-unread="" aria-hidden className="absolute right-1 top-1 size-1.5 rounded-full bg-accent ring-1 ring-surface" />}
            </Button>
          );
        })}
      </ToolbarGroup>
      <div data-window-controls="">
        <ToolbarGroup>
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
        </ToolbarGroup>
      </div>
    </>
  );
}
