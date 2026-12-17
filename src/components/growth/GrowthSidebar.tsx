import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { useGrowth } from "./GrowthProvider";
import NavItem from "../NavItem";
import { SidebarNavigation, SidebarSection } from "../Sidebar";
import { useT } from "../../i18n";
import { GROWTH_VIEW_META } from "../../lib/growthViewMeta";
import type { GrowthViewKey } from "./types";

const TodayIcon = GROWTH_VIEW_META.today.icon;
const DiaryIcon = GROWTH_VIEW_META.diary.icon;
const CapabilitiesIcon = GROWTH_VIEW_META.capabilities.icon;
const ChallengesIcon = GROWTH_VIEW_META.challenges.icon;
const ChronicleIcon = GROWTH_VIEW_META.chronicle.icon;

export default function GrowthSidebar({ active }: { active: boolean }) {
  const { t } = useT();
  const { state } = useWorkspace();
  const { view: page, capabilities, challenges, visit, setFilterDomainId } = useGrowth();
  const tab = state.tabs.find(item => item.id === state.activeId);
  const view = !active ? null : !tab ? page : tab.kind === "growth"
    ? tab.detailKind === "capability" ? "capabilities" : "challenges"
    : "diary";
  const capabilityCount = capabilities.length;
  const openChallengeCount = challenges.filter(item => item.status === "open").length;
  const onView = (next: GrowthViewKey) => {
    if (active && !tab) {
      if (next === "capabilities") setFilterDomainId(null);
    }
    visit(next);
  };

  return (
    <SidebarSection section="growth" label={t["nav.growth"]}>
      <SidebarNavigation className="space-y-0.5 pr-0.5">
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
    </SidebarSection>
  );
}
