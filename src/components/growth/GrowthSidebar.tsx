import { scrollPageToTop } from "../../lib/workspace/usePageScroll";
import { resolveGrowthTab } from "../../lib/workspace/tabRegistry";
import { useObjectActions } from "../../lib/useObjectActions";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { useGrowth } from "./GrowthProvider";
import NavItem from "../NavItem";
import { SidebarNavigation, SidebarSection } from "../Sidebar";
import { useT } from "../../i18n";
import { GROWTH_VIEW_META } from "../../lib/growthViewMeta";
import { focusedWorkspaceTab, type GrowthViewKey } from "../../lib/workspace/types";

const TodayIcon = GROWTH_VIEW_META.today.icon;
const DiaryIcon = GROWTH_VIEW_META.diary.icon;
const CapabilitiesIcon = GROWTH_VIEW_META.capabilities.icon;
const ChallengesIcon = GROWTH_VIEW_META.challenges.icon;
const ChronicleIcon = GROWTH_VIEW_META.chronicle.icon;

export default function GrowthSidebar({ active }: { active: boolean }) {
  const { t } = useT();
  const { state } = useWorkspace();
  const { view: page, visit, challengeFocus } = useGrowth();
  const { snapshot } = useObjectActions();
  const { capabilities = [], challenges = [] } = snapshot ?? {};
  const tab = focusedWorkspaceTab(state);
  const view = !active ? null : !tab ? page : tab.kind === "growth"
    ? tab.detailKind === "capability" ? "capabilities" : "challenges"
    : "diary";
  const capabilityCount = capabilities.length;
  const openChallengeCount = challenges.filter(item => item.status === "open").length;
  const onView = (next: GrowthViewKey) => {
    if (active && !tab && page === next) {
      scrollPageToTop("growth");
      return;
    }
    const season = tab?.kind === "growth" ? resolveGrowthTab(snapshot, tab).seasonId : null;
    visit(next, season ?? challengeFocus);
  };

  return (
    <SidebarSection section="growth" label={t["nav.growth"]} current={view ? t[GROWTH_VIEW_META[view].labelKey] : undefined}>
      <SidebarNavigation className="pr-0.5 [&_[data-nav-item]]:h-8 [&_[data-nav-item]]:!pl-6">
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
