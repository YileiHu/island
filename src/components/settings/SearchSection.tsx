import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import { SectionHeader, Select, SettingRow, Toggle } from "./controls";
import NumberInput from "../NumberInput";

export default function SearchSection() {
  const { t } = useT();
  const { values, set } = useSettings();

  const sorts = [
    { value: "title", label: t["pdf.sortTitle"] },
    { value: "modified", label: t["pdf.sortModified"] },
    { value: "added", label: t["pdf.sortAdded"] },
  ];
  return (
    <section>
      <SectionHeader title={t["settings.librarySort"]} />
      <div className="space-y-3">
        <SettingRow anchor="note_default_sort" label={t["settings.noteSort"]} description={t["settings.noteSortDesc"]}>
          <Select value={values.note_default_sort} options={sorts}
            onChange={v => set("note_default_sort", v as typeof values.note_default_sort)} />
        </SettingRow>
        <SettingRow anchor="canvas_default_sort" label={t["settings.canvasSort"]} description={t["settings.canvasSortDesc"]}>
          <Select value={values.canvas_default_sort} options={sorts}
            onChange={v => set("canvas_default_sort", v as typeof values.canvas_default_sort)} />
        </SettingRow>
        <SettingRow anchor="pdf_default_sort" label={t["settings.pdfDefaultSort"]} description={t["settings.pdfDefaultSortDesc"]}>
          <Select value={values.pdf_default_sort} options={[...sorts, { value: "pages", label: t["pdf.sortPages"] }]}
            onChange={v => set("pdf_default_sort", v as typeof values.pdf_default_sort)} />
        </SettingRow>
      </div>
      <div className="mt-10">
        <SectionHeader title={t["global.title"]} description={t["settings.searchDesc"]} />
      </div>

      <div className="space-y-3">
        <SettingRow anchor="search_result_limit" label={t["settings.searchLimit"]} description={t["settings.searchLimitDesc"]}>
          <NumberInput
            aria-label={t["settings.searchLimit"]}
            className="w-24 text-primary"
            value={values.search_result_limit}
            min={50}
            max={1000}
            step={50}
            onChange={(v) => v !== null && set("search_result_limit", v)}
          />
        </SettingRow>
        <SettingRow anchor="search_group_preview" label={t["settings.groupPreview"]} description={t["settings.groupPreviewDesc"]}>
          <NumberInput aria-label={t["settings.groupPreview"]} className="w-24 text-primary"
            value={values.search_group_preview} min={2} max={10} step={1}
            onChange={v => v !== null && set("search_group_preview", v)} />
        </SettingRow>
        <SettingRow anchor="search_show_recent" label={t["settings.showRecent"]} description={t["settings.showRecentDesc"]}>
          <Toggle ariaLabel={t["settings.showRecent"]} checked={values.search_show_recent}
            onChange={v => set("search_show_recent", v)} />
        </SettingRow>
      </div>
    </section>
  );
}
