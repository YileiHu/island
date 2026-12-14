import { useLayoutEffect, useMemo, useRef } from "react";
import { Columns3, ExternalLink, Flag, Gauge, Pencil, Sprout } from "lucide-react";
import type { GrowthTab, PaneProps } from "../../lib/workspace/types";
import { createSessionSlot } from "../../lib/workspace/sessions";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { artifactDateForSeason } from "../../lib/growth";
import { useT } from "../../i18n";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import { SkeletonRows } from "../Skeleton";
import Breadcrumbs from "../Breadcrumbs";
import Button from "../Button";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
import { resolveGrowthTab } from "../../lib/workspace/tabRegistry";
import { useGrowth } from "./GrowthProvider";
import { GROWTH_VIEW_META } from "./viewMeta";
import GrowthArtifactDetail from "./GrowthArtifactDetail";
import GrowthCapabilityDetail from "./GrowthCapabilityDetail";
import GrowthChallengeDetail from "./GrowthChallengeDetail";

const useDetailPosition = createSessionSlot<{ top: number }>(() => ({ top: 0 }));

export default function GrowthPane({ tab, parked, toolbarScope, splitOpen, focused, onFocus }: PaneProps<GrowthTab>) {
  const { t } = useT();
  const { closeSplit, openInSplit } = useWorkspace();
  const {
    data, loaded, loadFailed, retry, bump, tasks, domains, challenges, artifacts, seasons,
    setEvidenceTarget, openArtifact, openNewArtifact, openTask, setDeletingTask, openNewTask, openChallenge,
    handleTaskToggled, openCapabilityById, updateChallenge, setCapabilityModal, editChallenge, editArtifact,
    setReviewTarget, setResolveTarget, visit,
  } = useGrowth();
  const { selected, challenge, artifact } = resolveGrowthTab(data, tab);
  const linked = artifact && challenges.find((item) => item.id === artifact.challengeId);
  const seasonId = challenge?.seasonId ?? linked?.seasonId ?? null;
  const parent = tab.detailKind === "capability" ? "capabilities" : "challenges";
  const position = useDetailPosition();
  const toolbar = useMemo(() => {
    const splitLabel = t[splitOpen ? "workspace.closeSplit" : "workspace.openSplit"];
    return {
      title: (
        <Breadcrumbs
          parents={[
            { label: t["nav.growth"], onClick: () => visit("today") },
            { label: t[GROWTH_VIEW_META[parent].labelKey], onClick: () => visit(parent, seasonId) },
          ]}
          current={tab.title}
        />
      ),
      trailing: (
        <>
          {artifact?.url.trim() && (
            <Button variant="ghost" size="xs" onClick={() => void window.desktop.openUrl(artifact.url)}>
              <ExternalLink size={14} />{t["growth.artifactOpenLink"]}
            </Button>
          )}
          {(selected || challenge || artifact) && (
            <Button variant="ghost" size="xs" onClick={() => {
              if (selected) setCapabilityModal({ open: true, capability: selected });
              if (challenge) editChallenge(challenge, challenge.seasonId);
              if (artifact) editArtifact(artifact);
            }}>
              <Pencil size={14} />{t["growth.edit"]}
            </Button>
          )}
          {selected && (
            <Button variant="primary" size="xs" onClick={() => setReviewTarget(selected)}>
              <Gauge size={14} />{t["growth.review"]}
            </Button>
          )}
          {challenge?.status === "open" && (
            <Button variant="primary" size="xs" onClick={() => setResolveTarget(challenge)}>
              <Flag size={14} />{t["growth.challengeResolve"]}
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" active={splitOpen} title={splitLabel} aria-label={splitLabel}
            onClick={() => splitOpen ? closeSplit() : openInSplit(tab.id)}>
            <Columns3 size={15} />
          </Button>
        </>
      ),
    };
  }, [t, parent, visit, tab, seasonId, splitOpen, openInSplit, closeSplit,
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
    <EmptyState size="module" fill icon={<Sprout size={32} />} title={t["nav.growth"]}
      description={t["growth.loadFailed"]} cta={{ label: t["vault.retry"], onClick: retry }} />
  );
  return (
    <div ref={scroll} onMouseDown={focused ? undefined : onFocus}
      className="growth-view h-full min-w-0 overflow-y-auto [scrollbar-gutter:stable]">
      {loadFailed && <RetryNotice message={t["growth.refreshFailed"]} onRetry={bump} />}
      <div className="mx-auto w-full max-w-[1440px] px-[clamp(16px,3%,48px)] py-6">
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
            onTaskToggled={handleTaskToggled}
          />
        )}
        {challenge && (
          <GrowthChallengeDetail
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
          <GrowthArtifactDetail artifact={artifact} challenges={challenges} seasons={seasons}
            onOpenChallenge={openChallenge} onOpenCapability={openCapabilityById} />
        )}
      </div>
    </div>
  );
}
