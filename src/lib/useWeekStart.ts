import { useT } from "../i18n";
import { useSettings } from "./settings";

export function useWeekStart(): 0 | 1 {
  const { lang } = useT();
  const { values: { week_start } } = useSettings();
  return week_start === "monday" || (week_start === "language" && lang === "zh") ? 1 : 0;
}
