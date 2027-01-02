import type { Translation } from "../i18n/zh";
import { searchScore, searchTerms } from "../shared/search";
import { SETTING_KEYS, type SettingKey } from "../shared/settings";
import type { ShortcutAction } from "../shared/shortcuts";

export const SETTINGS_GROUPS = [
  { title: "settings.groupPersonal", items: ["general", "appearance", "shortcuts"] },
  { title: "settings.groupWorkspace", items: ["editor", "search", "reading", "journal"] },
  { title: "settings.groupTools", items: ["vaults", "external"] },
] as const;

export type SettingsCategory = typeof SETTINGS_GROUPS[number]["items"][number];
export const SETTINGS_CATEGORIES: readonly SettingsCategory[] = SETTINGS_GROUPS.flatMap(
  (group): readonly SettingsCategory[] => group.items,
);
export interface SettingsTarget { category: SettingsCategory; anchor?: string }

export function isSettingsCategory(value: unknown): value is SettingsCategory {
  return typeof value === "string" && (SETTINGS_CATEGORIES as readonly string[]).includes(value);
}

type Label = keyof Translation;
export const SETTINGS_LABELS = {
  general: "settings.catGeneral", appearance: "settings.catAppearance",
  vaults: "settings.catLibrary", editor: "settings.catEditor", search: "settings.catSearch",
  reading: "settings.catReading", journal: "settings.catJournal",
  shortcuts: "settings.catShortcuts", external: "settings.catExternal",
} as const satisfies Record<SettingsCategory, Label>;

export const SHORTCUT_LABELS = {
  globalSearch: "global.title", toggleReadEdit: "settings.shortcutToggleReadEdit",
  recentTab: "workspace.recentTab", reverseTab: "workspace.reverseTab",
  historyBack: "workspace.historyBack", historyForward: "workspace.historyForward",
  reopenClosed: "workspace.reopenClosed", properties: "properties.open", showMain: "settings.shortcutShowMain",
} satisfies Record<ShortcutAction, Label>;

// One entry per destination. A section can also expose actions and aliases that
// have no setting of their own. Only registered preferences participate in reset.
export type SettingAnchor = SettingKey | "ui_lang" | "reset" | "root" | "gallery" | "usage" | "notes" | "pdf"
  | "mobile-pair" | "mobile-diary"
  | "attachments" | "integrity" | "password" | "recovery" | `shortcut-${ShortcutAction}`;
type Entry = [SettingAnchor, Label, ...Label[]];
const rows: Record<SettingsCategory, Entry[]> = {
  general: [
    ["ui_lang", "settings.language"], ["restore_note_tabs", "settings.restoreTabs"],
    ["close_behavior", "settings.closeBehavior", "settings.closeTray"],
    ["auto_launch", "settings.autoLaunch"], ["auto_launch_hidden", "settings.autoLaunchHidden"],
    ["reset", "settings.reset"],
  ],
  appearance: [
    ["theme", "settings.themeGrid", "settings.themeCase"], ["color_mode", "settings.colorMode", "settings.modeDark", "settings.modeLight"],
    ["background_decoration", "settings.decoration"], ["motion", "settings.motion"],
    ["transparency_effects", "settings.transparency"],
  ],
  shortcuts: [
    ["double_shift_search", "global.shift"],
    ...Object.entries(SHORTCUT_LABELS).map(([action, label]): Entry => [`shortcut-${action as ShortcutAction}`, label]),
  ],
  editor: [
    ["default_notes_dir", "settings.defaultNotesDir"], ["note_insert_title", "settings.insertTitle"],
    ["image_path_style", "settings.imagePathStyle"], ["default_view", "settings.defaultView"],
    ["line_wrapping", "settings.lineWrapping"], ["autosave_delay", "settings.autosaveDelay"],
    ["indent_width", "settings.indentWidth"], ["slash_insert", "settings.slashInsert", "settings.slashInsertDesc"],
    ["content_font_size", "settings.fontSize"], ["content_line_height", "settings.lineHeight"],
    ["content_width", "settings.contentWidth"], ["show_frontmatter", "settings.showFrontmatter"],
    ["read_task_toggle", "settings.readTaskToggle"],
    ["md_colors_fixed", "settings.noteTextColors", "settings.mdColorsFixed", "settings.readingColors",
      "settings.bodyText", "settings.heading1", "settings.heading2", "settings.heading3", "settings.heading4",
      "settings.heading5", "settings.heading6", "settings.boldText"],
  ],
  search: [
    ["note_default_sort", "settings.noteSort"], ["canvas_default_sort", "settings.canvasSort"],
    ["pdf_default_sort", "settings.pdfDefaultSort"], ["search_result_limit", "settings.searchLimit"],
    ["search_group_preview", "settings.groupPreview"], ["search_show_recent", "settings.showRecent"],
  ],
  reading: [
    ["pdf_default_zoom", "settings.pdfDefaultZoom"], ["pdf_default_spread", "settings.pdfLayout", "pdf.reader.single", "pdf.reader.spread"],
    ["media_default_rate", "settings.mediaRate"], ["media_playback", "settings.playback", "media.mode", "media.stop", "media.sequence", "media.repeatOne"],
  ],
  journal: [
    ["week_start", "settings.weekStart", "settings.monday", "settings.sunday"], ["task_default_date", "settings.taskDate", "date.tomorrow", "growth.tasks.group.undated"],
    ["task_soon_days", "settings.soonDays"], ["diary_cover_title", "settings.diaryCoverTitle"],
    ["password", "private.diaryPassword"], ["recovery", "private.recovery"],
    ["private_lock_minutes", "private.lockAfter"],
  ],
  vaults: [
    ["root", "root.title", "storage.locations"], ["gallery", "storage.externalLibrary"], ["usage", "storage.usage"],
    ["notes", "storage.notes", "storage.new"], ["pdf", "library.pdfLibrary", "settings.pdfRescan"],
    ["attachments", "storage.attachmentsTitle", "root.cleanup"], ["integrity", "integrity.title"],
  ],
  external: [
    ["mobile_sync_enabled", "settings.mobileSync", "settings.mobileSyncEnable", "settings.mobileSyncHelp", "settings.mobileSyncFirewall"],
    ["mobile_sync_address", "settings.mobileSyncAddress", "settings.mobileSyncCopyAddress", "settings.mobileSyncAddressHint", "settings.mobileSyncMove"],
    ["mobile-pair", "settings.mobileSyncPair", "settings.mobileSyncPhone", "settings.mobileSyncReplace", "settings.mobileSyncRevoke", "settings.mobileSyncScan"],
    ["mobile_sync_same_subnet", "settings.mobileSyncSubnet", "settings.mobileSyncSubnetDesc"],
    ["mobile_sync_artwork", "settings.mobileSyncArtwork", "settings.mobileSyncCovers", "settings.mobileSyncContent", "settings.mobileSyncNoImages"],
    ["mobile-diary", "settings.mobileSyncDiary", "private.unlockTitle"],
    ["browser_path", "settings.browserPath", "settings.browserTitle", "settings.browserDefault", "settings.browserTest"],
  ],
};

export function pageSettings(category: SettingsCategory) {
  return SETTING_KEYS.filter(key =>
    (category === "editor" && key.startsWith("md_")) ||
    (category === "shortcuts" && key === "shortcuts") ||
    rows[category].some(([id]) => key === id));
}

export function searchSettings(query: string, t: Translation) {
  const terms = searchTerms(query);
  return SETTINGS_CATEGORIES.flatMap(category =>
    rows[category].flatMap(([id, label, ...aliases]) => {
      const title = t[label];
      const detail = t[SETTINGS_LABELS[category]];
      const score = searchScore(terms, title, [detail, ...aliases.map(alias => t[alias])].join(" "));
      const anchor = "settings-" + (id === "color_mode" ? "theme" : id);
      return score < 0 ? [] : [{ key: id, title, detail, score, target: { category, anchor } }];
    }),
  ).sort((a, b) => a.score - b.score);
}
