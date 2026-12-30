import { useObjectActions } from "../../lib/useObjectActions";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Flag, Gauge, Sprout } from "lucide-react";
import type { GrowthTab, PaneProps } from "../../lib/workspace/types";
import { createSessionSlot } from "../../lib/workspace/sessions";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { artifactDateForSeason } from "../../lib/growth";
import { useT } from "../../i18n";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import { SkeletonRows } from "../Skeleton";
import Breadcrumbs from "../Breadcrumbs";
import Button from "../Button";
import { ToolbarPropertiesButton, ToolbarEditButton, ToolbarSplitButton } from "../ToolbarControls";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
import { resolveGrowthTab } from "../../lib/workspace/tabRegistry";
import { useGrowth } from "./GrowthProvider";
import { GROWTH_VIEW_META } from "../../lib/growthViewMeta";
import GrowthArtifactDetail from "./GrowthArtifactDetail";
import GrowthCapabilityDetail from "./GrowthCapabilityDetail";
import GrowthChallengeDetail from "./GrowthChallengeDetail";
import desk from "../Desk.module.css";

const useDetailPosition = createSessionSlot<{ top: number }>(() => ({ top: 0 }));

export default function GrowthPane({ tab, parked, toolbarScope, splitOpen, focused, onFocus }: PaneProps<GrowthTab>) {
  const {
    snapshot: data, tasks,
    records: { openChallenge, openCapabilityById, openArtifact, openTask },
  } = useObjectActions();
  const { domains = [], challenges = [], artifacts = [], seasons = [] } = data ?? {};
  const { t } = useT();
  const { closeSplit, openInSplit } = useWorkspace();
  const {
    loaded, loadFailed, retry, bump,
    setEvidenceTarget, openNewArtifact, setDeletingTask, openNewTask,
    handleTaskToggled, updateChallenge, updateArtifact, challengeGuards, setCapabilityModal, editChallenge, editArtifact,
    setReviewTarget, setResolveTarget, visit, challengeFocus,
  } = useGrowth();
  const { selected, challenge, artifact, seasonId } = resolveGrowthTab(data, tab);
  const capabilityLevel = data?.capabilities.find(item => item.id === (challenge ?? artifact)?.capabilityId)?.level;
  const season = seasons.find(item => item.id === seasonId);
  const position = useDetailPosition();
  const toolbar = useMemo(() => {
    return {
      title: (
        <Breadcrumbs
          icon={GROWTH_VIEW_META.challenges.icon}
          parents={[
            { label: t[GROWTH_VIEW_META.challenges.labelKey], onClick: () => visit("challenges", selected ? challengeFocus : null) },
            ...(season ? [{ label: season.title, onClick: () => visit("challenges", season.id) }] : []),
          ]}
          current={tab.title}
        />
      ),
      actions: (
        <>
          {(selected || challenge || artifact) && (
            <ToolbarEditButton label={t["growth.edit"]} onClick={() => {
              if (selected) setCapabilityModal({ open: true, capability: selected });
              if (challenge) editChallenge(challenge);
              if (artifact) editArtifact(artifact);
            }} />
          )}
          {tab.uid && <ToolbarPropertiesButton target={{ ref: { kind: tab.detailKind, uid: tab.uid } }} />}
          <ToolbarSplitButton active={splitOpen} onClick={() => splitOpen ? closeSplit() : openInSplit(tab.id)} />
        </>
      ),
      trailing: (selected || challenge?.status === "open") && (
        <>
          {selected && (
            <Button variant="primary" size="xs" onClick={() => setReviewTarget(selected)}>
              <Gauge size={16} />{t["growth.review"]}
            </Button>
          )}
          {challenge?.status === "open" && (
            <Button variant="primary" size="xs" onClick={() => setResolveTarget(challenge)}>
              <Flag size={16} />{t["growth.challengeResolve"]}
            </Button>
          )}
        </>
      ),
    };
  }, [t, challengeFocus, visit, tab, season, splitOpen, openInSplit, closeSplit,
    selected, challenge, artifact, setCapabilityModal, editChallenge, editArtifact, setReviewTarget, setResolveTarget]);
  useToolbarContribution(toolbarScope, toolbar);

  const scroll = useRef<HTMLDivElement>(null);
  const ready = !!(selected || challenge || artifact);
  useLayoutEffect(() => {
    const node = scroll.current;
    if (!node || !ready || parked) return;
    // Evidence and Markdown can finish loading after the first layout.
    const observer = new ResizeObserver(restore);
    function restore() {
      if (!node) return;
      node.scrollTop = position.top;
      if (node.scrollTop >= position.top - 1) observer.disconnect();
    }
    if (node.lastElementChild) observer.observe(node.lastElementChild);
    restore();
    const stop = () => observer.disconnect();
    node.addEventListener("wheel", stop);
    node.addEventListener("pointerdown", stop);
    return () => {
      stop();
      node.removeEventListener("wheel", stop);
      node.removeEventListener("pointerdown", stop);
      position.top = node.scrollTop;
    };
  }, [ready, parked, position]);

  if (!loaded) return <SkeletonRows count={7} className="p-2" />;
  if (!data) return (
    <EmptyState size="module" fill icon={<Sprout size={32} className="text-faint" />} title={t["nav.growth"]}
      description={t["growth.loadFailed"]} cta={{ label: t["vault.retry"], onClick: retry }} />
  );
  return (
    <div onMouseDown={focused ? undefined : onFocus}
      className={`${desk.materials} ${desk.desk} relative h-full min-w-0 overflow-hidden`}>
      <div ref={scroll} className="relative isolate h-full min-w-0 overflow-y-auto [scrollbar-gutter:stable]">
        {loadFailed && <RetryNotice variant="soft" message={t["growth.refreshFailed"]} onRetry={bump} />}
        <div className="mx-auto w-full max-w-[1440px] px-[clamp(16px,3%,48px)] pb-10 pt-7">
          {selected && (
            <GrowthCapabilityDetail
              capability={selected}
              domain={domains.find((item) => item.id === selected.domainId) ?? null}
              onAddEvidence={() => setEvidenceTarget(selected)}
              onChanged={bump}
              tasks={tasks}
              challenges={challenges}
              artifacts={artifacts}
              onOpenArtifact={openArtifact}
              onNewArtifact={() => openNewArtifact({ capabilityId: selected.id })}
              onOpenTask={openTask}
              onDeleteTask={setDeletingTask}
              onNewTask={openNewTask}
              onOpenChallenge={openChallenge}
              onNewChallenge={() => editChallenge(null, selected.id)}
              onTaskToggled={handleTaskToggled}
            />
          )}
          {challenge && (
            <GrowthChallengeDetail parked={parked}
              key={challenge.uid}
              guard={(guard) => {
                if (guard) challengeGuards.current.set(challenge.uid, guard);
                else challengeGuards.current.delete(challenge.uid);
              }}
              capabilityLevel={capabilityLevel}
              challenge={challenge}
              artifacts={artifacts}
              tasks={[...tasks.open, ...tasks.completed]}
              onOpenArtifact={openArtifact}
              onNewArtifact={() => openNewArtifact({
                challengeId: challenge.id,
                capabilityId: challenge.capabilityId,
                createdOn: artifactDateForSeason(seasons.find((item) => item.id === challenge.seasonId) ?? null),
              })}
              onOpenTask={openTask}
              onDeleteTask={setDeletingTask}
              onNewTask={openNewTask}
              onTaskToggled={handleTaskToggled}
              onOpenCapability={openCapabilityById}
              onUpdated={updateChallenge}
              onChanged={bump}
            />
          )}
          {artifact && (
            <GrowthArtifactDetail key={artifact.uid} onUpdated={updateArtifact} capabilityLevel={capabilityLevel} artifact={artifact} challenges={challenges} seasons={seasons}
              onOpenChallenge={openChallenge} onOpenCapability={openCapabilityById} />
          )}
        </div>
      </div>
    </div>
  );
}
