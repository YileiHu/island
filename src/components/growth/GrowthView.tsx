import Breadcrumbs from "../Breadcrumbs";
import { useCallback, useMemo } from "react";
import { Sprout } from "lucide-react";
import { ToolbarCreateButton } from "../ToolbarControls";
import { SkeletonRows } from "../Skeleton";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
import { useToolbar, useToolbarContribution } from "../toolbar/ToolbarProvider";
import { useT } from "../../i18n";
import type { DiaryEntrySummary, GrowthCapability } from "../../shared/models";
import { capabilityPalette } from "../../lib/growth";
import { useDiaryVault } from "../../lib/diaryVault";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { makeNoteDoc } from "../../lib/workspace/types";
import GrowthBoard from "./GrowthBoard";
import GrowthChallengeBoard from "./GrowthChallengeBoard";
import GrowthTodayView from "./GrowthTodayView";
import GrowthDiaryArchive from "./GrowthDiaryArchive";
import GrowthChronicleView from "./GrowthChronicleView";
import { GROWTH_VIEW_META } from "../../lib/growthViewMeta";
import { useGrowth } from "./GrowthProvider";

interface Props {
  active: boolean;
}

export default function GrowthView({ active }: Props) {
  const { t } = useT();
  const diary = useDiaryVault();
  const workspace = useWorkspace();
  const {
    data, tasks, loaded, loadFailed, bump, retry, capabilities, challenges, artifacts, domains, seasons,
    openChallenge, openCapabilityById, openArtifact, openNewArtifact, openTask, openNewTask, handleTaskToggled,
    setDeletingTask, setEvidenceTarget, setCapabilityModal, editChallenge, editArtifact, setReviewTarget,
    setResolveTarget, filterDomainId, setFilterDomainId, setDeletingArtifact, setDeletingCapability,
    setDomainModalOpen, version, currentSeason, view, setView, challengeFocus, setChallengeFocus,
  } = useGrowth();
  const openToday = useCallback(() => setView("today"), [setView]);

  const diaryVaultPath = diary.vaultPath;
  const diaryLocked = diary.locked;
  const diaryReady = diary.diaryReady;
  // Only a readable or locked diary has a usable path for chronicle reads.
  const diaryPassPath = diaryReady || diaryLocked ? diaryVaultPath : "";

  const openDiaryEntry = useCallback((entry: DiaryEntrySummary) => {
    if (!diaryReady) return;
    workspace.openDoc(makeNoteDoc(diaryVaultPath, entry.path, entry.title, "diary"));
  }, [diaryReady, diaryVaultPath, workspace]);

  const capabilityColors = useMemo(
    () => capabilityPalette(domains, capabilities),
    [domains, capabilities],
  );
  // The capability page's 本赛季 lens: capabilities any challenge of the
  // running season points at. Null means no season is running, so the lens
  // stays disabled.
  const seasonCapabilityIds = useMemo(() => {
    if (!currentSeason) return null;
    const ids = new Set<number>();
    for (const challenge of challenges) {
      if (challenge.seasonId === currentSeason.id && challenge.capabilityId !== null) {
        ids.add(challenge.capabilityId);
      }
    }
    return ids;
  }, [challenges, currentSeason]);
  const annualNotes = data?.annualNotes ?? [];
  const chronicleEntries = data?.chronicleEntries ?? [];

  const openNew = useCallback(() => {
    setCapabilityModal({ open: true, capability: null });
  }, []);

  const openCapability = useCallback((capability: GrowthCapability) => {
    openCapabilityById(capability.id);
  }, [openCapabilityById]);

  // The challenges view owns its own actions (season picker / edit season /
  // add challenge / add work) and registers them under a side key; the module
  // toolbar merges them in.
  const challengeActions = useToolbar("growth:challenge-actions");
  // The capability board registers its filters and count the same way.
  const capabilityActions = useToolbar("growth:capability-actions");
  // The chronicle page owns the year filter plus the add-moment / edit-summary
  // actions for the selected year.
  const chronicleActions = useToolbar("growth:chronicle-actions");
  // The embedded diary contributes its save status, insert action and mode
  // switch. The Today view owns focus, lock and delete.
  const todayActions = useToolbar("growth:today-actions");
  const diaryActions = useToolbar("growth:diary-actions");
  const diaryEditorActions = useToolbar("growth:diary-editor");

  // Empty pages already carry their create CTA inside the guide; the toolbar
  // entries would only duplicate it, so they stay hidden until there is data.
  const capabilitiesEmpty = loaded && data !== null && capabilities.length === 0;
  const seasonsEmpty = loaded && data !== null && seasons.length === 0;

  const ViewIcon = GROWTH_VIEW_META[view].icon;
  const viewLabelKey = GROWTH_VIEW_META[view].labelKey;
  const toolbar = useMemo(() => {
    const current = view === "diary" ? diaryActions
      : view === "challenges" ? (seasonsEmpty ? null : challengeActions)
      : view === "chronicle" ? chronicleActions
      : view === "capabilities" ? (capabilitiesEmpty ? null : capabilityActions)
      : diaryEditorActions;
    return {
      title: <Breadcrumbs icon={ViewIcon} parents={[]} current={t[viewLabelKey]} />,
      subtitle: current?.subtitle,
      tabs: current?.tabs,
      controls: current?.controls,
      actions: view === "today" && todayActions?.actions ? (
        <>
          {current?.actions}
          {todayActions.actions}
        </>
      ) : current?.actions,
      trailing: view === "capabilities" ? (
        <>
          {current?.trailing}
          <ToolbarCreateButton label={t["growth.newCapability"]} onClick={openNew} />
        </>
      ) : current?.trailing,
    };
  }, [
    t, view, ViewIcon, viewLabelKey, openNew, challengeActions, capabilityActions,
    chronicleActions, todayActions, diaryActions, diaryEditorActions, capabilitiesEmpty, seasonsEmpty,
  ]);
  useToolbarContribution("module:growth", toolbar);

  return (
    <div className="relative flex h-full">
      <div key={view} className="growth-view flex min-h-0 min-w-0 flex-1 flex-col">
        {loadFailed && data && (
          <RetryNotice message={t["growth.refreshFailed"]} onRetry={bump} />
        )}
        {!loaded ? (
          <SkeletonRows count={7} className="p-2" />
        ) : !data ? (
          <EmptyState
            size="module"
            fill
            icon={<Sprout size={32} className="text-faint" />}
            title={t["nav.growth"]}
            description={t["growth.loadFailed"]}
            cta={{ label: t["vault.retry"], onClick: retry }}
          />
        ) : view === "today" ? (
          <GrowthTodayView
            active={active}
            tasks={tasks}
            capabilityColors={capabilityColors}
            seasons={seasons}
            onOpenTask={openTask}
            onDeleteTask={setDeletingTask}
            onTaskToggled={handleTaskToggled}
            onChanged={bump}
            onOpenSeason={setChallengeFocus}
          />
        ) : view === "challenges" ? (
          <GrowthChallengeBoard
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
        ) : view === "diary" ? (
          <GrowthDiaryArchive
            active={active}
            tasks={tasks}
            onOpenToday={openToday}
            onOpenTask={openTask}
          />
        ) : view === "chronicle" ? (
          <GrowthChronicleView
            version={version}
            seasons={seasons}
            challenges={challenges}
            artifacts={artifacts}
            annualNotes={annualNotes}
            chronicleEntries={chronicleEntries}
            domains={domains}
            capabilities={capabilities}
            tasks={tasks}
            onOpenSeason={setChallengeFocus}
            onOpenArtifact={openArtifact}
            onDeleteArtifact={setDeletingArtifact}
            onChanged={bump}
            diaryReady={diaryReady}
            diaryLocked={diaryLocked}
            diaryVaultPath={diaryPassPath}
            onOpenToday={openToday}
            onOpenDiaryEntry={openDiaryEntry}
          />
        ) : (
          <GrowthBoard
            domains={domains}
            capabilities={capabilities}
            seasonCapabilityIds={seasonCapabilityIds}
            filterDomainId={filterDomainId}
            onFilterDomain={setFilterDomainId}
            onEditDomains={() => setDomainModalOpen(true)}
            onOpen={openCapability}
            onNew={openNew}
            onEditCapability={(capability) => setCapabilityModal({ open: true, capability })}
            onReviewCapability={setReviewTarget}
            onAddEvidence={setEvidenceTarget}
            onNewTask={(capability) => openNewTask({ capabilityId: capability.id })}
            onDeleteCapability={setDeletingCapability}
          />
        )}
      </div>
    </div>
  );
}
