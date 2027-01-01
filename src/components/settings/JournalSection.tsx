import { useT } from "../../i18n";
import { useSettings } from "../../lib/settings";
import { TASK_HORIZONS } from "../../shared/settings";
import { SectionHeader, Select, SettingRow } from "./controls";
import DiarySection from "./DiarySection";

export default function JournalSection({ onSaved }: { onSaved: () => void }) {
  const { t } = useT();
  const { values, set } = useSettings();
  return (
    <section>
      <SectionHeader title={t["settings.calendarTasks"]} />
      <div className="space-y-3">
        <SettingRow anchor="week_start" label={t["settings.weekStart"]} description={t["settings.weekStartDesc"]}>
          <Select value={values.week_start} options={[
            { value: "language", label: t["settings.followLanguage"] },
            { value: "monday", label: t["settings.monday"] },
            { value: "sunday", label: t["settings.sunday"] },
          ]} onChange={v => set("week_start", v as typeof values.week_start)} />
        </SettingRow>
        <SettingRow anchor="task_default_date" label={t["settings.taskDate"]} description={t["settings.taskDateDesc"]}>
          <Select value={values.task_default_date} options={[
            { value: "today", label: t["date.today"] },
            { value: "tomorrow", label: t["date.tomorrow"] },
            { value: "undated", label: t["growth.tasks.group.undated"] },
          ]} onChange={v => set("task_default_date", v as typeof values.task_default_date)} />
        </SettingRow>
        <SettingRow anchor="task_soon_days" label={t["settings.soonDays"]} description={t["settings.soonDaysDesc"]}>
          <Select value={values.task_soon_days} options={TASK_HORIZONS.map(value => ({
            value, label: t["growth.tasks.group.soon"].replace("{days}", value),
          }))} onChange={v => set("task_soon_days", v as typeof values.task_soon_days)} />
        </SettingRow>
      </div>
      <div id="settings-diary" className="mt-10 scroll-mt-8">
        <DiarySection onSaved={onSaved} />
      </div>
    </section>
  );
}
