import {
  CalendarDays,
  NotebookPen,
  Radar,
  Route,
  ScrollText,
  type LucideIcon,
} from "lucide-react";
import type { Translation } from "../i18n/zh";
import type { GrowthViewKey } from "./workspace/types";

/**
 * One source of truth for the growth module's view icons and labels — the
 * sidebar and the view toolbar both render from here.
 */
export const GROWTH_VIEW_META: Record<
  GrowthViewKey,
  { icon: LucideIcon; labelKey: keyof Translation }
> = {
  today: { icon: CalendarDays, labelKey: "growth.view.today" },
  diary: { icon: NotebookPen, labelKey: "growth.view.diary" },
  capabilities: { icon: Radar, labelKey: "growth.view.capabilities" },
  challenges: { icon: Route, labelKey: "growth.view.challenges" },
  chronicle: { icon: ScrollText, labelKey: "growth.view.chronicle" },
};
