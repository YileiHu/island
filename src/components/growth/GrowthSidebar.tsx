import { BookOpen, CalendarDays, NotebookPen, Puzzle, Route } from "lucide-react";
import CollapsibleSidebar from "../CollapsibleSidebar";
import { ModuleSidebar } from "../AppSidebarSlot";
import NavItem from "../NavItem";
import { useT } from "../../i18n";
import type { GrowthViewKey } from "./types";

interface Props {
  active: boolean;
  view: GrowthViewKey;
  onView: (view: GrowthViewKey) => void;
  capabilityCount: number;
  openChallengeCount: number;
}

export default function GrowthSidebar({
  active,
  view,
  onView,
  capabilityCount,
  openChallengeCount,
}: Props) {
  const { t } = useT();

  return (
    <ModuleSidebar active={active}>
      <CollapsibleSidebar>
        <nav className="space-y-0.5">
          <NavItem
            active={view === "today"}
            leading={<CalendarDays size={14} />}
            label={t["growth.view.today"]}
            onClick={() => onView("today")}
          />
          <NavItem
            active={view === "diary"}
            leading={<NotebookPen size={14} />}
            label={t["growth.view.diary"]}
            onClick={() => onView("diary")}
          />
          <NavItem
            active={view === "capabilities"}
            leading={<Puzzle size={14} />}
            label={t["growth.view.capabilities"]}
            trailing={capabilityCount > 0 ? capabilityCount : undefined}
            onClick={() => onView("capabilities")}
          />
          <NavItem
            active={view === "challenges"}
            leading={<Route size={14} />}
            label={t["growth.view.challenges"]}
            trailing={openChallengeCount > 0 ? openChallengeCount : undefined}
            onClick={() => onView("challenges")}
          />
          <NavItem
            active={view === "chronicle"}
            leading={<BookOpen size={14} />}
            label={t["growth.view.chronicle"]}
            onClick={() => onView("chronicle")}
          />
        </nav>
      </CollapsibleSidebar>
    </ModuleSidebar>
  );
}
