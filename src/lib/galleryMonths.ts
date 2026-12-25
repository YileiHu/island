import { useCallback, useMemo } from "react";
import { useT } from "../i18n";
import type { GalleryTimeline } from "../shared/models";

export function useGalleryMonthLabel() {
  const { t, lang } = useT();
  const monthFormat = useMemo(() => new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en",
    { year: "numeric", month: "long", timeZone: "UTC" }), [lang]);
  return useCallback((value: string) => !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? t["gallery.source.unknown"]
    : monthFormat.format(new Date(value + "-01T00:00:00Z")), [monthFormat, t]);
}

export function monthOffset(months: GalleryTimeline["months"], month: string, ascending = false) {
  // Match orderBy: capture groups follow the direction, NULLs always come last.
  return months.reduce((sum, row) => {
    const earlier = month === "unknown" || (ascending ? row.month < month : row.month > month);
    return earlier && row.month !== "unknown" ? sum + row.count : sum;
  }, 0);
}
