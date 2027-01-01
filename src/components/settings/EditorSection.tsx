import Badge from "../Badge";
import NoteColors from "./NoteColors";
import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import { SectionHeader, Select, SettingBlock, SettingRow, Slider, TextField, Toggle } from "./controls";

export default function EditorSection() {
  const { t } = useT();
  const { values, set } = useSettings();

  return (
    <section>
      <SectionHeader title={t["settings.noteCreation"]} />
      <div className="space-y-3">
        <SettingRow anchor="default_notes_dir"
          label={<span className="flex flex-wrap items-center gap-2">
            {t["settings.defaultNotesDir"]}
            <Badge variant="outline">{t["storage.relativeBadge"]}</Badge>
          </span>}
          description={t["settings.defaultNotesDirDesc"]}
        >
          <div className="w-56 max-w-full">
            <TextField mono ariaLabel={t["settings.defaultNotesDir"]} value={values.default_notes_dir} onCommit={v => set("default_notes_dir", v.trim())}
              placeholder={t["settings.defaultNotesDirPlaceholder"]} />
          </div>
        </SettingRow>
        <SettingRow anchor="note_insert_title" label={t["settings.insertTitle"]} description={t["settings.insertTitleDesc"]}>
          <Toggle ariaLabel={t["settings.insertTitle"]} checked={values.note_insert_title} onChange={v => set("note_insert_title", v)} />
        </SettingRow>
        <SettingRow anchor="image_path_style" label={t["settings.imagePathStyle"]} description={t["settings.imagePathStyleDesc"]}>
          <Select
            value={values.image_path_style}
            options={[
              { value: "note", label: t["settings.imagePathStyleNote"] },
              { value: "vault", label: t["settings.imagePathStyleVault"] },
              { value: "name", label: t["settings.imagePathStyleName"] },
            ]}
            onChange={v => set("image_path_style", v as typeof values.image_path_style)}
          />
        </SettingRow>
      </div>
      <div className="mt-10">
        <SectionHeader title={t["settings.editing"]} description={t["settings.editorDesc"]} />
      </div>

      <div className="space-y-3">
        <SettingRow anchor="default_view" label={t["settings.defaultView"]} description={t["settings.defaultViewDesc"]}>
          <Select
            value={values.default_view}
            options={[
              { value: "read", label: t["settings.viewRead"] },
              { value: "edit", label: t["settings.viewEdit"] },
            ]}
            onChange={(v) => set("default_view", v as "read" | "edit")}
          />
        </SettingRow>

        <SettingRow anchor="line_wrapping" label={t["settings.lineWrapping"]} description={t["settings.lineWrappingDesc"]}>
          <Toggle ariaLabel={t["settings.lineWrapping"]} checked={values.line_wrapping} onChange={(v) => set("line_wrapping", v)} />
        </SettingRow>

        <SettingRow anchor="autosave_delay" label={t["settings.autosaveDelay"]} description={t["settings.autosaveDelayDesc"]}>
          <Slider
            ariaLabel={t["settings.autosaveDelay"]}
            value={values.autosave_delay}
            min={300}
            max={3000}
            step={100}
            format={(v) => `${v} ms`}
            onChange={(v) => set("autosave_delay", v)}
          />
        </SettingRow>

        <SettingRow anchor="indent_width" label={t["settings.indentWidth"]} description={t["settings.indentWidthDesc"]}>
          <Select
            value={String(values.indent_width)}
            options={[
              { value: "2", label: t["settings.indent2"] },
              { value: "4", label: t["settings.indent4"] },
              { value: "6", label: t["settings.indent6"] },
              { value: "8", label: t["settings.indent8"] },
            ]}
            onChange={(v) => set("indent_width", Number(v))}
          />
        </SettingRow>
        <SettingRow anchor="slash_insert" label={t["settings.slashInsert"]} description={t["settings.slashInsertDesc"]}>
          <Toggle ariaLabel={t["settings.slashInsert"]} checked={values.slash_insert} onChange={v => set("slash_insert", v)} />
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

        <SettingRow anchor="content_font_size" label={t["settings.fontSize"]} description={t["settings.fontSizeDesc"]}>
          <Slider
            ariaLabel={t["settings.fontSize"]}
            value={values.content_font_size}
            min={12}
            max={20}
            step={0.5}
            format={(v) => `${v}px`}
            onChange={(v) => set("content_font_size", v)}
          />
        </SettingRow>

        <SettingRow anchor="content_line_height" label={t["settings.lineHeight"]} description={t["settings.lineHeightDesc"]}>
          <Slider
            ariaLabel={t["settings.lineHeight"]}
            value={values.content_line_height}
            min={1.4}
            max={2}
            step={0.05}
            format={(v) => v.toFixed(2)}
            onChange={(v) => set("content_line_height", v)}
          />
        </SettingRow>

        <SettingRow anchor="content_width" label={t["settings.contentWidth"]} description={t["settings.contentWidthDesc"]}>
          <Slider
            ariaLabel={t["settings.contentWidth"]}
            value={values.content_width}
            min={560}
            max={1000}
            step={20}
            format={(v) => `${v}px`}
            onChange={(v) => set("content_width", v)}
          />
        </SettingRow>

        <SettingRow anchor="show_frontmatter" label={t["settings.showFrontmatter"]} description={t["settings.showFrontmatterDesc"]}>
          <Toggle ariaLabel={t["settings.showFrontmatter"]} checked={values.show_frontmatter} onChange={(v) => set("show_frontmatter", v)} />
        </SettingRow>
        <SettingRow anchor="read_task_toggle" label={t["settings.readTaskToggle"]} description={t["settings.readTaskToggleDesc"]}>
          <Toggle ariaLabel={t["settings.readTaskToggle"]} checked={values.read_task_toggle} onChange={v => set("read_task_toggle", v)} />
        </SettingRow>
      </div>

      <div className="mt-10">
        <SectionHeader title={t["settings.readingColors"]} />
      </div>
      <NoteColors />
    </section>
  );
}
