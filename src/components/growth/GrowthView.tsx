import { useDelayedLoading } from "../../lib/useTidePhase";
import { AnimatedValuesActive } from "../../lib/useAnimatedValues";
import { animateViewEntrance } from "../../lib/motion";
import { useObjectActions } from "../../lib/useObjectActions";
import Breadcrumbs from "../Breadcrumbs";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Sprout } from "lucide-react";
import { ToolbarGroup } from "../ToolbarControls";
import { SkeletonRows } from "../Skeleton";
import { LoadingFade } from "../TideLoader";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
import { useToolbar, useToolbarContribution } from "../toolbar/ToolbarProvider";
import { useT } from "../../i18n";
import { capabilityPalette } from "../../lib/growth";
import GrowthChallengeBoard from "./GrowthChallengeBoard";
import GrowthTodayView from "./GrowthTodayView";
import { GROWTH_VIEW_META } from "../../lib/growthViewMeta";
import { useGrowth } from "./GrowthProvider";
import desk from "../Desk.module.css";

interface Props {
  active: boolean;
}

// Keep subscriptions outside the contributing views. A docked block toolbar
// registers fresh JSX on render, so rerendering its editor here would loop.
function GrowthToolbar({ view }: { view: keyof typeof GROWTH_VIEW_META }) {
  const { t } = useT();
  const challengeActions = useToolbar("growth:challenge-actions");
  // The embedded diary contributes its save status, insert action and mode
  // switch. The journal owns the book and task drawer.
  const todayActions = useToolbar("growth:today-actions");
  const diaryEditorActions = useToolbar("growth:diary-editor");

  const ViewIcon = GROWTH_VIEW_META[view].icon;
  const viewLabelKey = GROWTH_VIEW_META[view].labelKey;
  const toolbar = useMemo(() => {
    const current = view === "challenges" ? challengeActions : diaryEditorActions;
    return {
      title: <Breadcrumbs icon={ViewIcon} parents={[]} current={t[viewLabelKey]} />,
      parent: view === "today" ? todayActions?.parent : current?.parent,
      subtitle: current?.subtitle,
      tabs: current?.tabs,
      controls: current?.controls,
      actions: view === "today" && todayActions?.actions ? (
        <ToolbarGroup>
          {current?.actions}
          {todayActions.actions}
        </ToolbarGroup>
      ) : current?.actions,
      trailing: view === "today" && todayActions?.trailing ? (
        <>
          {current?.trailing}
          {todayActions.trailing}
        </>
      ) : current?.trailing,
    };
  }, [
    t, view, ViewIcon, viewLabelKey, challengeActions,
    todayActions, diaryEditorActions,
  ]);
  useToolbarContribution("module:growth", toolbar);
  return null;
}

export default function GrowthView({ active }: Props) {
  const { t } = useT();
  const {
    snapshot: data, tasks,
    records: { openChallenge, openArtifact, openTask },
  } = useObjectActions();
  const { capabilities = [], challenges = [], artifacts = [], domains = [], seasons = [] } = data ?? {};
  const {
    loaded, loadFailed, bump, retry,
    openNewArtifact, openNewTask, handleTaskToggled,
    setDeletingTask, editChallenge, editArtifact,
    setResolveTarget, setDeletingArtifact, view, challengeFocus, setChallengeFocus,
  } = useGrowth();

  // The journal keeps one editor and one drawer after its first visit.
  // Hiding the book must not suspend the vault lock or save effects.
  const journalActive = active && view === "today" && loaded && !!data;
  const [visitedJournal, setVisitedJournal] = useState(false);
  useEffect(() => {
    if (journalActive) setVisitedJournal(true);
  }, [journalActive]);

  const pane = useRef<HTMLDivElement>(null);
  const previous = useRef(active ? view : null);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = active ? view : null;
    if (!active || before === view || !pane.current || document.hidden) return;
    // Follow the order of the two destinations on a single horizontal axis.
    return animateViewEntrance(pane.current, view === "today" ? -16 : 16, 0, 0.76,
      { duration: "slow", easing: "in-out" });
  }, [active, view]);
  // Only the incoming page animates this wrapper. Child effects can wait
  // for the actual finish without a timer or another render of the desk.
  const waitForEntrance = useCallback(async () => {
    const slide = pane.current?.getAnimations()[0];
    if (slide) await slide.finished.catch(() => {}); // Interrupted or motion disabled
  }, []);
  const showSkeleton = useDelayedLoading(active && !loaded);

  const capabilityColors = useMemo(
    () => capabilityPalette(domains, capabilities),
    [domains, capabilities],
  );

  return (
    <AnimatedValuesActive value={active}>
      <GrowthToolbar view={view} />
      <LoadingFade pending={!loaded} className="h-full min-w-0" contentClassName="flex h-full min-w-0 flex-col"
        placeholder={showSkeleton ? <SkeletonRows count={7} className="p-2" /> : null}>
        {loadFailed && data && (
          <RetryNotice variant="soft" message={t["growth.refreshFailed"]} onRetry={bump} />
        )}
        {!loaded ? null : !data ? (
          <EmptyState
            size="module"
            fill
            icon={<Sprout size={32} className="text-faint" />}
            title={t["nav.growth"]}
            description={t["growth.loadFailed"]}
            cta={{ label: t["vault.retry"], onClick: retry }}
          />
        ) : (
          <div className={`${desk.materials} ${desk.desk} relative min-h-0 flex-1 overflow-hidden`}>
            <div ref={pane} className="relative isolate flex h-full flex-col">
              {(journalActive || visitedJournal) && (
                <GrowthTodayView
                  active={journalActive}
                  waitForEntrance={waitForEntrance}
                  tasks={tasks}
                  domains={domains}
                  capabilities={capabilities}
                  capabilityColors={capabilityColors}
                  onOpenTask={openTask}
                  onNewTask={openNewTask}
                  onDeleteTask={setDeletingTask}
                  onTaskToggled={handleTaskToggled}
                  onChanged={bump}
                />
              )}
              {view === "challenges" && (
                <GrowthChallengeBoard
                  domains={domains}
                  capabilities={capabilities}
                  seasons={seasons}
                  challenges={challenges}
                  artifacts={artifacts}
                  selectedSeasonId={challengeFocus}
                  onSelectSeason={setChallengeFocus}
                  onChanged={bump}
                  onOpenChallenge={openChallenge}
                  onEditChallenge={editChallenge}
                  onResolve={setResolveTarget}
                  onOpenArtifact={openArtifact}
                  onEditArtifact={editArtifact}
                  onNewArtifact={openNewArtifact}
                  onDeleteArtifact={setDeletingArtifact}
                />
              )}
            </div>
          </div>
        )}
      </LoadingFade>
    </AnimatedValuesActive>
  );
}
