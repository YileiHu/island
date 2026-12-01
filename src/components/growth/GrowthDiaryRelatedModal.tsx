import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import Modal from "../Modal";
import { SkeletonRows } from "../Skeleton";
import { useT } from "../../i18n";
import { plainTextExcerpt } from "../../lib/growth";
import type { DiaryEntrySummary } from "../../shared/models";

interface Props {
  open: boolean;
  /** Range label, e.g. a season title or a year. */
  label: string;
  entries: DiaryEntrySummary[];
  loading: boolean;
  onClose: () => void;
  onOpenEntry: (entry: DiaryEntrySummary) => void;
}

function weekdayLabel(date: string, lang: "zh" | "en"): string {
  const value = new Date(`${date}T00:00:00`);
  if (Number.isNaN(value.getTime())) return "";
  return value.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", { weekday: "short" });
}

/**
 * Read-only list of diary entries behind a season or a year. Rows open the
 * note tab; the modal itself never edits.
 */
export default function GrowthDiaryRelatedModal({
  open,
  label,
  entries,
  loading,
  onClose,
  onOpenEntry,
}: Props) {
  const { t, lang } = useT();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${t["growth.diary.relatedTitle"]}${label ? ` · ${label}` : ""}`}
      layout="document"
    >
      <div className="mx-auto w-full max-w-[820px] px-2 pb-4">
        {loading ? (
          <SkeletonRows count={5} />
        ) : entries.length === 0 ? (
          <EmptyState size="card" text={t["growth.diary.relatedEmpty"]} />
        ) : (
          <ul className="space-y-1">
            {entries.map((entry) => (
              <li key={entry.path}>
                <ItemRow
                  onPrimaryClick={() => onOpenEntry(entry)}
                  leading={(
                    <span className="flex w-14 flex-shrink-0 flex-col items-start text-caption tabular-nums">
                      <span className="font-medium text-primary">{entry.date.slice(5)}</span>
                      <span className="text-meta text-faint">{weekdayLabel(entry.date, lang)}</span>
                    </span>
                  )}
                  title={(
                    <span className="block min-w-0">
                      <span className="block truncate text-body text-primary">
                        {plainTextExcerpt(entry.preview, 160) || entry.title}
                      </span>
                    </span>
                  )}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
