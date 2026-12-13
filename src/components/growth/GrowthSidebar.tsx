import CollapsibleSidebar from "../CollapsibleSidebar";
import { ModuleSidebar } from "../AppSidebarSlot";
import NavItem from "../NavItem";
import { SidebarNavigation } from "../Sidebar";
import { useT } from "../../i18n";
import { GROWTH_VIEW_META } from "./viewMeta";
import type { GrowthViewKey } from "./types";

const TodayIcon = GROWTH_VIEW_META.today.icon;
const DiaryIcon = GROWTH_VIEW_META.diary.icon;
const CapabilitiesIcon = GROWTH_VIEW_META.capabilities.icon;
const ChallengesIcon = GROWTH_VIEW_META.challenges.icon;
const ChronicleIcon = GROWTH_VIEW_META.chronicle.icon;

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
        <nav>
          <SidebarNavigation className="grid gap-1">
            <NavItem
              active={view === "today"}
              leading={<TodayIcon size={16} />}
              label={t[GROWTH_VIEW_META.today.labelKey]}
              onClick={() => onView("today")}
            />
            <NavItem
              active={view === "diary"}
              leading={<DiaryIcon size={16} />}
              label={t[GROWTH_VIEW_META.diary.labelKey]}
              onClick={() => onView("diary")}
            />
            <NavItem
              active={view === "capabilities"}
              className="mt-3"
              leading={<CapabilitiesIcon size={16} />}
              label={t[GROWTH_VIEW_META.capabilities.labelKey]}
              trailing={capabilityCount > 0 ? capabilityCount : undefined}
              onClick={() => onView("capabilities")}
            />
            <NavItem
              active={view === "challenges"}
              leading={<ChallengesIcon size={16} />}
              label={t[GROWTH_VIEW_META.challenges.labelKey]}
              trailing={openChallengeCount > 0 ? openChallengeCount : undefined}
              onClick={() => onView("challenges")}
            />
            <NavItem
              active={view === "chronicle"}
              leading={<ChronicleIcon size={16} />}
              label={t[GROWTH_VIEW_META.chronicle.labelKey]}
              onClick={() => onView("chronicle")}
            />
          </SidebarNavigation>
        </nav>
      </CollapsibleSidebar>
    </ModuleSidebar>
  );
}
