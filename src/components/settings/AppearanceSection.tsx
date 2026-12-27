import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import { useTheme } from "../../theme/ThemeProvider";
import ThemeOptions from "../ThemeOptions";
import { SectionHeader, Select, SettingBlock, SettingRow, Slider, Toggle } from "./controls";
import NoteColors from "./NoteColors";

export default function AppearanceSection() {
  const { t, lang } = useT();
  const { values, set } = useSettings();
  const { theme, themeId, setTheme, mode, setMode, resolvedMode, pinned } = useTheme();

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

        <SettingBlock label={(
          <span className="flex flex-wrap items-baseline justify-between gap-2">
            {t["settings.themeGrid"]}
            <span className="text-control text-[var(--accent-text)]">{lang === "zh" ? theme.name : theme.nameEn}</span>
          </span>
        )}>
          <ThemeOptions
            activeId={themeId}
            onSelect={setTheme}
            labelFor={(th) => lang === "zh" ? th.name : th.nameEn}
            titleFor={(th, hint) => `${th.name} · ${th.nameEn}${hint}`}
            className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(148px,30%)),1fr))] gap-1.5"
            ariaLabel={t["settings.themeGrid"]}
          />
        </SettingBlock>
      </div>

      <div className="mt-10">
        <SectionHeader title={t["settings.visualEffects"]} />
      </div>
      <div className="space-y-3">
        <SettingRow label={t["settings.decoration"]} description={t["settings.decorationDesc"]}>
          <Select
            value={values.background_decoration}
            options={[
              { value: "off", label: t["settings.motionOff"] },
              { value: "soft", label: t["settings.decorationSoft"] },
              { value: "standard", label: t["settings.decorationStandard"] },
            ]}
            onChange={(v) => set("background_decoration", v as typeof values.background_decoration)}
          />
        </SettingRow>

        <SettingRow label={t["settings.motion"]} description={t["settings.motionDesc"]}>
          <Select
            value={values.motion}
            options={[
              { value: "system", label: t["settings.modeSystem"] },
              { value: "on", label: t["settings.motionOn"] },
              { value: "off", label: t["settings.motionOff"] },
            ]}
            onChange={(v) => set("motion", v as typeof values.motion)}
          />
        </SettingRow>

        <SettingRow label={t["settings.transparency"]} description={t["settings.transparencyDesc"]}>
          <Toggle checked={values.transparency_effects} onChange={(v) => set("transparency_effects", v)} />
        </SettingRow>
      </div>

      <div className="mt-10">
        <SectionHeader title={t["settings.typography"]} />
      </div>
      <div className="space-y-3">
        <SettingBlock label={t["settings.typePreview"]}>
          <div className="rounded-card border border-line bg-base">
            <article className="markdown-preview mx-auto max-w-[var(--content-width)] px-[clamp(16px,6%,40px)] py-6">
              <h2>{t["settings.sampleTitle"]}</h2>
              <p>{t["settings.sampleBody"]}<strong>{t["settings.sampleBold"]}</strong></p>
            </article>
          </div>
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
      </div>

      <div className="mt-10">
        <SectionHeader title={t["settings.readingColors"]} />
      </div>
      <NoteColors />
    </section>
  );
}
