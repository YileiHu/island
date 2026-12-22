import { BookOpen, CalendarDays, Flag, History, ListPlus, Lock, LockOpen, Plus, Settings, Zap } from "lucide-react";
import { useContextMenu } from "../../lib/useContextMenu";
import { useToast } from "../../lib/toast";
import { useDiaryVault } from "../../lib/diaryVault";
import { dateKey } from "../../lib/dates";
import { menuGroups } from "../../lib/menuGroups";
import { scrollPageToTop } from "../../lib/workspace/usePageScroll";
import { resolveGrowthTab } from "../../lib/workspace/tabRegistry";
import { useObjectActions } from "../../lib/useObjectActions";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { useGrowth } from "./GrowthProvider";
import NavItem from "../NavItem";
import { SidebarNavigation, SidebarSection } from "../Sidebar";
import { useT } from "../../i18n";
import { GROWTH_VIEW_META } from "../../lib/growthViewMeta";
import { focusedWorkspaceTab, makeSystemTab, type GrowthViewKey } from "../../lib/workspace/types";

const TodayIcon = GROWTH_VIEW_META.today.icon;
const DiaryIcon = GROWTH_VIEW_META.diary.icon;
const CapabilitiesIcon = GROWTH_VIEW_META.capabilities.icon;
const ChallengesIcon = GROWTH_VIEW_META.challenges.icon;
const ChronicleIcon = GROWTH_VIEW_META.chronicle.icon;

export default function GrowthSidebar({ active }: { active: boolean }) {
  const { t } = useT();
  const { state, openDoc } = useWorkspace();
  const { view: page, visit, challengeFocus, openNewTask, setCapabilityModal, editChallenge,
    currentSeason, captureTask } = useGrowth();
  const { snapshot, openDiary } = useObjectActions();
  const { onContextMenu } = useContextMenu();
  const toast = useToast();
  const { diaryReady, locked, vaultLock, vaultPath } = useDiaryVault();
  const task = { label: t["growth.tasks.new"], icon: <ListPlus size={14} />, onClick: () => openNewTask() };
  const capability = { label: t["growth.newCapability"], icon: <Plus size={14} />,
    onClick: () => setCapabilityModal({ open: true, capability: null }) };
  const challenge = currentSeason ? [{ label: t["growth.newChallenge"], icon: <Flag size={14} />,
    onClick: () => editChallenge(null) }] : [];
  const previous = snapshot?.seasons.filter(item => item.startDate < (currentSeason?.startDate ?? dateKey(new Date())))
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const seasons = menuGroups(currentSeason ? [{ label: t["sidebar.currentSeason"], icon: <CalendarDays size={14} />,
    onClick: () => visit("challenges", currentSeason.id) }] : [], challenge, previous ? [{
    label: t["growth.viewRecap"], icon: <History size={14} />, onClick: () => visit("challenges", previous.id),
  }] : []);
  const today = diaryReady ? [{ label: t["tray.diary"], icon: <BookOpen size={14} />,
    onClick: () => visit("today") }] : [];
  const yesterday = async () => {
    const day = new Date();
    day.setDate(day.getDate() - 1);
    const date = dateKey(day);
    try {
      const entry = await window.desktop.getDiaryToday(vaultPath, date);
      if (!entry.path) return void toast(t["sidebar.noYesterday"]);
      await openDiary(vaultPath, { date, path: entry.path, title: date });
    } catch { toast(t["growth.diary.loadFailed"], "error"); }
  };
  const diary = menuGroups(diaryReady ? [...today, {
    label: t["sidebar.yesterday"], icon: <History size={14} />, onClick: yesterday,
  }] : [], [
    ...(locked ? [{ label: t["private.unlock"], icon: <LockOpen size={14} />,
      onClick: () => vaultLock.requestUnlock(vaultPath, undefined, t["growth.view.diary"]) }] :
      diaryReady ? [{ label: t["private.lockNow"], icon: <Lock size={14} />, onClick: () => void vaultLock.lock(vaultPath) }] : []),
    { label: t["nav.settings"], icon: <Settings size={14} />, onClick: () => openDoc({
      ...makeSystemTab("settings"), settingsTarget: { category: "vaults", anchor: "settings-diary" },
    }) },
  ]);
  const daily = menuGroups([task, { label: t["sidebar.quick"], icon: <Zap size={14} />,
    onClick: captureTask }], today);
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
    <SidebarSection section="growth" menu={[task, ...today, capability, ...challenge]} label={t["nav.growth"]} current={view ? t[GROWTH_VIEW_META[view].labelKey] : undefined}>
      <SidebarNavigation className="pr-0.5 [&_[data-nav-item]]:h-8 [&_[data-nav-item]]:!pl-6">
        <NavItem
          onContextMenu={event => onContextMenu(event, daily)}
          active={view === "today"}
          leading={<TodayIcon size={16} />}
          label={t[GROWTH_VIEW_META.today.labelKey]}
          onClick={() => onView("today")}
        />
        <NavItem
          onContextMenu={event => onContextMenu(event, diary)}
          active={view === "diary"}
          leading={<DiaryIcon size={16} />}
          label={t[GROWTH_VIEW_META.diary.labelKey]}
          onClick={() => onView("diary")}
        />
        <NavItem
          onContextMenu={event => onContextMenu(event, [capability])}
          active={view === "capabilities"}
          leading={<CapabilitiesIcon size={16} />}
          label={t[GROWTH_VIEW_META.capabilities.labelKey]}
          trailing={capabilityCount > 0 ? capabilityCount : undefined}
          onClick={() => onView("capabilities")}
        />
        <NavItem
          onContextMenu={seasons.length ? event => onContextMenu(event, seasons) : undefined}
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
