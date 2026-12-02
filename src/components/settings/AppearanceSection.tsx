import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import { useTheme } from "../../theme/ThemeProvider";
import ThemeOptions from "../ThemeOptions";
import { SectionHeader, Select, SettingBlock, SettingRow, Slider, Toggle } from "./controls";
import NoteColors from "./NoteColors";

export default function AppearanceSection() {
  const { t } = useT();
  const { values, set } = useSettings();
  const { themeId, setTheme, mode, setMode, resolvedMode, pinned } = useTheme();

  const pinnedHint = t[resolvedMode === "dark" ? "settings.themeLockedDark" : "settings.themeLockedLight"];

  return (
    <section>
      <SectionHeader title={t["settings.appearance"]} description={t["settings.appearanceDesc"]} />

      <div className="space-y-3">
        <SettingRow
          label={t["settings.colorMode"]}
          description={pinned ? pinnedHint : t["settings.colorModeDesc"]}
        >
          <Select
            value={pinned ? resolvedMode : mode}
            disabled={pinned}
            options={[
              { value: "dark", label: t["settings.modeDark"] },
              { value: "light", label: t["settings.modeLight"] },
              { value: "system", label: t["settings.modeSystem"] },
            ]}
            onChange={(v) => setMode(v as "dark" | "light" | "system")}
          />
        </SettingRow>

        <SettingBlock label={t["settings.themeGrid"]}>
          <ThemeOptions
            activeId={themeId}
            onSelect={setTheme}
            labelFor={(th) => th.name}
            titleFor={(th, hint) => `${th.name} · ${th.nameEn}${hint}`}
            className="grid grid-cols-4 gap-1"
            separatorSpan="col-span-4"
            ariaLabel={t["settings.themeGrid"]}
          />
        </SettingBlock>

        <SettingRow label={t["settings.fontSize"]} description={t["settings.fontSizeDesc"]}>
          <Slider
            value={values.content_font_size}
            min={12}
            max={20}
            step={0.5}
            format={(v) => `${v}px`}
            onChange={(v) => set("content_font_size", v)}
          />
        </SettingRow>

        <SettingRow label={t["settings.lineHeight"]} description={t["settings.lineHeightDesc"]}>
          <Slider
            value={values.content_line_height}
            min={1.4}
            max={2}
            step={0.05}
            format={(v) => v.toFixed(2)}
            onChange={(v) => set("content_line_height", v)}
          />
        </SettingRow>

        <SettingRow label={t["settings.contentWidth"]} description={t["settings.contentWidthDesc"]}>
          <Slider
            value={values.content_width}
            min={560}
            max={1000}
            step={20}
            format={(v) => `${v}px`}
            onChange={(v) => set("content_width", v)}
          />
        </SettingRow>

        <SettingRow label={t["settings.showFrontmatter"]} description={t["settings.showFrontmatterDesc"]}>
          <Toggle checked={values.show_frontmatter} onChange={(v) => set("show_frontmatter", v)} />
        </SettingRow>

        <NoteColors />
      </div>
    </section>
  );
}
