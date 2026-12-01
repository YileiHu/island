import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Flag,
  ImagePlus,
  Pencil,
  Plus,
  Swords,
  Trash2,
  Trophy,
} from "lucide-react";
import Button from "../Button";
import DashedCard from "../DashedCard";
import ItemRow from "../ItemRow";
import SectionCard from "../SectionCard";
import SegmentedToggle from "../SegmentedToggle";
import SelectButton from "../SelectButton";
import SortableList from "../SortableList";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import ConfirmDialog from "../ConfirmDialog";
import GrowthEmptyGuide from "./GrowthEmptyGuide";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import {
  artifactDateForSeason,
  levelGrade,
  plainTextExcerpt,
  seasonArtifacts as seasonArtifactsFor,
  seasonOrdinalOf,
  seasonTimeline,
} from "../../lib/growth";
import GrowthSeasonPoster from "./GrowthSeasonPoster";
import GrowthGradeMark from "./GrowthGradeMark";
import { ChallengeStatusIcon } from "./GrowthBadges";
import GrowthArtifactCard from "./GrowthArtifactCard";
import GrowthChallengeDetail from "./GrowthChallengeDetail";
import type {
  GrowthArtifact,
  GrowthCapability,
  GrowthChallenge,
  GrowthDomain,
  GrowthResolveResult,
  GrowthSeason,
  GrowthTask,
  GrowthTasksPayload,
} from "../../shared/models";
import type { GrowthArtifactDefaults, GrowthDiaryFilter, GrowthTaskDefaults } from "./types";
import { CHALLENGE_STATUS_KEYS } from "./labels";
import GrowthChallengeModal from "./GrowthChallengeModal";
import GrowthResolveModal from "./GrowthResolveModal";
import GrowthSeasonModal from "./GrowthSeasonModal";
import GrowthSeasonCloseModal from "./GrowthSeasonCloseModal";

interface Props {
  seasons: GrowthSeason[];
  challenges: GrowthChallenge[];
  artifacts: GrowthArtifact[];
  capabilities: GrowthCapability[];
  domains: GrowthDomain[];
  tasks: GrowthTasksPayload;
  /** Season to open on mount, e.g. jumping in from the chronicle chapters. */
  focusSeasonId?: number | null;
  /** Challenge to open on mount, e.g. jumping in from a capability detail. */
  openChallengeId?: number | null;
  onChallengeOpened?: () => void;
  onChanged: () => void;
  onOpenTask: (task: GrowthTask) => void;
  onNewTask: (defaults: GrowthTaskDefaults) => void;
  onDeleteTask: (task: GrowthTask) => void;
  onTaskToggled: (task: GrowthTask, action: "completed" | "reopened") => void;
  onOpenCapability: (capabilityId: number) => void;
  onOpenArtifact: (artifact: GrowthArtifact) => void;
  onEditArtifact: (artifact: GrowthArtifact) => void;
  onNewArtifact: (defaults?: GrowthArtifactDefaults) => void;
  onDeleteArtifact: (artifact: GrowthArtifact) => void;
  diaryReady?: boolean;
  onOpenRelatedDiary?: (filter: GrowthDiaryFilter) => void;
}

export default function GrowthChallengeBoard({
  seasons,
  challenges,
  artifacts,
  capabilities,
  domains,
  tasks,
  focusSeasonId = null,
  openChallengeId = null,
  onChallengeOpened,
  onChanged,
  onOpenTask,
  onNewTask,
  onDeleteTask,
  onTaskToggled,
  onOpenCapability,
  onOpenArtifact,
  onEditArtifact,
  onNewArtifact,
  onDeleteArtifact,
  diaryReady = false,
  onOpenRelatedDiary,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [challengeModal, setChallengeModal] = useState<{ open: boolean; challenge: GrowthChallenge | null }>({
    open: false,
    challenge: null,
  });
  const [resolveTarget, setResolveTarget] = useState<GrowthChallenge | null>(null);
  const [detail, setDetail] = useState<GrowthChallenge | null>(null);
  const [seasonModal, setSeasonModal] = useState<{ open: boolean; season: GrowthSeason | null }>({
    open: false,
    season: null,
  });
  const [seasonCloseTarget, setSeasonCloseTarget] = useState<GrowthSeason | null>(null);
  const [deletingChallenge, setDeletingChallenge] = useState<GrowthChallenge | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("all");

  // Opening a related diary note from a detail modal must not leave the
  // detail floating over the document tab.
  useEffect(() => {
    const close = () => setDetail(null);
    window.addEventListener("prism:growth-close-details", close);
    return () => window.removeEventListener("prism:growth-close-details", close);
  }, []);
  const [selectedSeasonId, setSelectedSeasonId] = useState<number | null>(focusSeasonId);
  // Drag order shown until the refetch lands, so the row does not snap back.
  const [pendingOrder, setPendingOrder] = useState<{
    seasonId: number;
    ids: number[];
    source: GrowthChallenge[];
  } | null>(null);

  const seasonHistory = useMemo(() => seasonTimeline(seasons), [seasons]);
  const currentSeason = useMemo(
    () => seasons.find((season) => season.closedAt === null) ?? null,
    [seasons],
  );
  // Picking a season keeps its poster (and memory) on screen even after it ends.
  const activeSeason = useMemo(
    () =>
      seasons.find((season) => season.id === selectedSeasonId) ??
      currentSeason ??
      seasonHistory[seasonHistory.length - 1] ??
      null,
    [seasons, selectedSeasonId, currentSeason, seasonHistory],
  );
  const seasonChallenges = useMemo(
    () =>
      activeSeason ? challenges.filter((item) => item.seasonId === activeSeason.id) : challenges,
    [challenges, activeSeason],
  );
  const orderedSeasonChallenges = useMemo(() => {
    if (!pendingOrder || activeSeason === null || pendingOrder.seasonId !== activeSeason.id) {
      return seasonChallenges;
    }
    const rank = new Map(pendingOrder.ids.map((id, index) => [id, index]));
    return [...seasonChallenges].sort(
      (a, b) =>
        (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
  }, [seasonChallenges, pendingOrder, activeSeason]);
  // A new parent snapshot means the server is authoritative again.
  useEffect(() => {
    if (pendingOrder && challenges !== pendingOrder.source) setPendingOrder(null);
  }, [challenges, pendingOrder]);
  const seasonArtifacts = useMemo(
    () => (activeSeason ? seasonArtifactsFor(artifacts, challenges, activeSeason) : artifacts),
    [artifacts, challenges, activeSeason],
  );
  const seasonOrdinal = useMemo(
    () => seasonOrdinalOf(seasons, activeSeason?.id ?? null) || 1,
    [seasons, activeSeason],
  );
  // Newest first in the toolbar select: the running season is the one people
  // jump back to, and the past ones read as history below it.
  const seasonSelectOptions = useMemo(
    () =>
      seasonHistory
        .map((season, index) => ({ value: String(season.id), label: `S${index + 1} · ${season.title}` }))
        .reverse(),
    [seasonHistory],
  );
  // A settled season has nothing left to act on: the list is always the full
  // record and the filter control is not shown at all.
  const filterLocked = activeSeason !== null && activeSeason.closedAt !== null;
  const effectiveFilter = filterLocked ? "all" : filter;
  const visibleChallenges = useMemo(
    () =>
      effectiveFilter === "open"
        ? orderedSeasonChallenges.filter((item) => item.status === "open")
        : orderedSeasonChallenges,
    [orderedSeasonChallenges, effectiveFilter],
  );
  const openCount = seasonChallenges.filter((item) => item.status === "open").length;

  // The challenge list defaults to the full record; "进行中" is a narrowing
  // the user opts into. Finished seasons always show everything.
  useEffect(() => {
    if (!activeSeason) return;
    setFilter("all");
  }, [activeSeason?.id, activeSeason?.closedAt]);

  // Jumped in from the chronicle: show that season's poster straight away.
  useEffect(() => {
    if (focusSeasonId !== null) setSelectedSeasonId(focusSeasonId);
  }, [focusSeasonId]);

  // Jumped in from a capability detail: open that challenge straight away.
  useEffect(() => {
    if (openChallengeId === null) return;
    const target = challenges.find((challenge) => challenge.id === openChallengeId);
    if (target) {
      setSelectedSeasonId(target.seasonId);
      setDetail(target);
    }
    onChallengeOpened?.();
  }, [openChallengeId, challenges, onChallengeOpened]);

  const addWork = useCallback(() => {
    onNewArtifact({ createdOn: artifactDateForSeason(activeSeason) });
  }, [onNewArtifact, activeSeason]);

  // Dragging inside the "open" filter must not move the hidden resolved rows:
  // re-insert the visible order into the full season list at the same slots.
  const reorderChallenges = (from: number, to: number) => {
    if (from === to || !activeSeason) return;
    const nextVisible = [...visibleChallenges];
    const [moved] = nextVisible.splice(from, 1);
    if (!moved) return;
    nextVisible.splice(to, 0, moved);
    const visibleIds = new Set(visibleChallenges.map((item) => item.id));
    const visibleSlots: number[] = [];
    orderedSeasonChallenges.forEach((item, index) => {
      if (visibleIds.has(item.id)) visibleSlots.push(index);
    });
    const nextSeason = [...orderedSeasonChallenges];
    visibleSlots.forEach((slot, index) => {
      nextSeason[slot] = nextVisible[index] ?? nextSeason[slot];
    });
    const ids = nextSeason.map((item) => item.id);
    // Paint the new order before the network round-trip; the effect above
    // clears it as soon as the refreshed parent snapshot arrives.
    setPendingOrder({ seasonId: activeSeason.id, ids, source: challenges });
    void window.prism
      .reorderGrowthChallenges(ids)
      .then(() => onChanged())
      .catch(() => {
        setPendingOrder(null);
        showToast(t["common.actionFailed"], "error");
      });
  };

  // Season actions live in the module toolbar; the board owns them because it
  // owns the selected season. GrowthView merges this into its own contribution.
  const seasonToolbarActions = useMemo(
    () => (
      <>
        {seasons.length > 1 && (
          <SelectButton
            className="w-56 flex-shrink-0"
            variant="pill"
            align="right"
            value={String(activeSeason?.id ?? "")}
            options={seasonSelectOptions}
            onChange={(value) => setSelectedSeasonId(Number(value))}
            placeholder={t["growth.season.switcher"]}
          />
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          title={t["growth.newSeason"]}
          aria-label={t["growth.newSeason"]}
          onClick={() => setSeasonModal({ open: true, season: null })}
        >
          <Plus size={15} />
        </Button>
        {activeSeason && (
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              title={t["growth.addChallenge"]}
              aria-label={t["growth.addChallenge"]}
              onClick={() => setChallengeModal({ open: true, challenge: null })}
            >
              <Swords size={15} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              title={t["growth.newArtifact"]}
              aria-label={t["growth.newArtifact"]}
              onClick={addWork}
            >
              <ImagePlus size={15} />
            </Button>
          </>
        )}
        {activeSeason && diaryReady && onOpenRelatedDiary && (
          <Button
            variant="ghost"
            size="icon-sm"
            title={t["growth.diary.relatedTitle"]}
            aria-label={t["growth.diary.relatedTitle"]}
            onClick={() => onOpenRelatedDiary({
              from: activeSeason.startDate,
              to: activeSeason.endDate,
              label: activeSeason.title,
            })}
          >
            <BookOpen size={15} />
          </Button>
        )}
        {activeSeason && (
          <Button
            variant="ghost"
            size="icon-sm"
            title={t["growth.editSeason"]}
            aria-label={t["growth.editSeason"]}
            onClick={() => setSeasonModal({ open: true, season: activeSeason })}
          >
            <Pencil size={15} />
          </Button>
        )}
        {activeSeason && activeSeason.closedAt === null && (
          <Button
            variant="ghost"
            size="icon-sm"
            title={t["growth.seasonClose"]}
            aria-label={t["growth.seasonClose"]}
            onClick={() => setSeasonCloseTarget(activeSeason)}
          >
            <Flag size={15} />
          </Button>
        )}
      </>
    ),
    [activeSeason, addWork, seasonSelectOptions, seasons.length, t, diaryReady, onOpenRelatedDiary],
  );
  const seasonToolbarContribution = useMemo(
    () => ({ actions: seasonToolbarActions }),
    [seasonToolbarActions],
  );
  useToolbarContribution("growth:challenge-actions", seasonToolbarContribution);

  const handleResolved = (result: GrowthResolveResult) => {
    if (result.capability && result.snapshot) {
      const cap = result.capability;
      showToast(
        t["growth.challengePassedToast"]
          .replace("{name}", cap.name)
          .replace("{level}", levelGrade(cap.level)),
      );
    } else {
      showToast(t["growth.challengeRecordedToast"]);
    }
    setDetail(result.challenge);
    onChanged();
  };

  const removeChallenge = async () => {
    if (!deletingChallenge) return;
    try {
      await window.prism.deleteGrowthChallenge(deletingChallenge.id);
      onChanged();
      setDeletingChallenge(null);
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  };

  const openEdit = (challenge: GrowthChallenge) => {
    setChallengeModal({ open: true, challenge });
  };

  const openResolve = (challenge: GrowthChallenge) => {
    setResolveTarget(challenge);
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-4">
      {activeSeason ? (
        <GrowthSeasonPoster
          season={activeSeason}
          ordinal={seasonOrdinal}
          challenges={challenges}
          onNewChallenge={() => setChallengeModal({ open: true, challenge: null })}
          onOpenChallenge={(challenge) => setDetail(challenge)}
        />
      ) : (
        <GrowthEmptyGuide
          center
          icon={<Trophy size={24} />}
          eyebrow={t["growth.guide.eyebrow"]}
          title={t["growth.poster.noSeason"]}
          primary={{
            label: t["growth.newSeason"],
            onClick: () => setSeasonModal({ open: true, season: null }),
            icon: <Plus size={12} />,
          }}
        />
      )}

      {activeSeason && (
        <SectionCard
          className="mt-4"
          title={t["growth.challenges"]}
          count={seasonChallenges.length}
          headerActions={
            filterLocked ? undefined : (
              <div className="flex items-center gap-2">
                <span className="text-caption tabular-nums text-faint">
                  {t["growth.challengeOpenCount"].replace("{count}", String(openCount))}
                </span>
                <SegmentedToggle
                  value={filter}
                  options={[
                    { value: "all", label: t["growth.filter.all"] },
                    { value: "open", label: t["growth.challengeStatus.open"] },
                  ]}
                  onChange={(value) => setFilter(value as "open" | "all")}
                />
              </div>
            )
          }
          bodyClassName="p-2"
        >
          {seasonChallenges.length === 0 ? (
            <div className="flex justify-center py-6">
              <Button
                variant="primary"
                size="sm"
                onClick={() => setChallengeModal({ open: true, challenge: null })}
              >
                <Plus size={12} />
                {t["growth.addChallenge"]}
              </Button>
            </div>
          ) : visibleChallenges.length > 0 ? (
            <SortableList
              className="motion-stagger"
              items={visibleChallenges}
              itemId={(challenge) => String(challenge.id)}
              onReorder={reorderChallenges}
              renderItem={(challenge) => {
                const works = artifacts.filter((artifact) => artifact.challengeId === challenge.id);
                return (
                  <ItemRow
                    onPrimaryClick={() => setDetail(challenge)}
                    tooltip={
                      challenge.description.trim() || plainTextExcerpt(challenge.body, 100) || undefined
                    }
                    leading={
                      challenge.status === "open" ? undefined : (
                        <ChallengeStatusIcon value={challenge.status} />
                      )
                    }
                    title={challenge.title}
                    meta={
                      <span className="flex flex-shrink-0 items-center gap-2 text-caption text-faint">
                        <GrowthGradeMark
                          level={challenge.difficultyLevel}
                          variant="chip"
                          title={t["growth.challengeDifficulty"]}
                        />
                        {challenge.capabilityName && (
                          <span className="hidden max-w-[140px] truncate md:block">
                            {challenge.capabilityName}
                          </span>
                        )}
                        <span className="whitespace-nowrap">
                          {t[CHALLENGE_STATUS_KEYS[challenge.status]]}
                        </span>
                        {works.length > 0 && (
                          <span className="hidden whitespace-nowrap tabular-nums sm:inline">
                            {t["growth.challengeWorkCount"].replace("{count}", String(works.length))}
                          </span>
                        )}
                      </span>
                    }
                    menuItems={
                      challenge.status === "open"
                        ? [
                            {
                              label: t["growth.challengeResolve"],
                              icon: <CheckCircle2 size={14} />,
                              onClick: () => openResolve(challenge),
                            },
                            {
                              label: t["growth.edit"],
                              icon: <Pencil size={14} />,
                              onClick: () => openEdit(challenge),
                            },
                            {
                              label: t["menu.delete"],
                              icon: <Trash2 size={14} />,
                              danger: true,
                              onClick: () => setDeletingChallenge(challenge),
                            },
                          ]
                        : [
                            {
                              label: t["growth.edit"],
                              icon: <Pencil size={14} />,
                              onClick: () => openEdit(challenge),
                            },
                            {
                              label: t["menu.delete"],
                              icon: <Trash2 size={14} />,
                              danger: true,
                              onClick: () => setDeletingChallenge(challenge),
                            },
                          ]
                    }
                  />
                );
              }}
              renderOverlay={(challenge) => (
                <div className="flex items-center gap-2 px-2 py-1.5 text-body text-primary">
                  <span className="truncate">{challenge.title}</span>
                  <GrowthGradeMark
                    level={challenge.difficultyLevel}
                    variant="chip"
                    title={t["growth.challengeDifficulty"]}
                    className="ml-auto"
                  />
                </div>
              )}
            />
          ) : null}
        </SectionCard>
      )}

      {activeSeason && (
        <section className="mt-5">
          <header className="mb-2 flex items-center gap-2">
            <span className="text-caption text-muted">{t["growth.artifacts"]}</span>
            <span className="text-caption tabular-nums text-faint">{seasonArtifacts.length}</span>
          </header>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {seasonArtifacts.length === 0 ? (
              <DashedCard
                shape="card"
                onClick={addWork}
                label={t["growth.newArtifact"]}
                className="flex aspect-[16/10] w-full items-center justify-center text-faint hover:text-secondary"
              >
                <Plus size={20} />
              </DashedCard>
            ) : (
              seasonArtifacts.map((artifact) => (
                <GrowthArtifactCard
                  key={artifact.id}
                  artifact={artifact}
                  onOpen={onOpenArtifact}
                  onEdit={onEditArtifact}
                  onDelete={onDeleteArtifact}
                />
              ))
            )}
          </div>
        </section>
      )}

      <GrowthChallengeModal
        open={challengeModal.open}
        challenge={challengeModal.challenge}
        capabilities={capabilities}
        domains={domains}
        seasons={seasons}
        defaultSeasonId={activeSeason?.id ?? currentSeason?.id ?? null}
        onClose={() => setChallengeModal({ open: false, challenge: null })}
        onSaved={(saved) => {
          setDetail((current) => (current?.id === saved.id ? saved : current));
          onChanged();
        }}
      />

      <GrowthChallengeDetail
        open={detail !== null}
        challenge={detail}
        artifacts={artifacts}
        tasks={[...tasks.open, ...tasks.completed]}
        seasons={seasons}
        onClose={() => setDetail(null)}
        onEdit={openEdit}
        onResolve={openResolve}
        onOpenArtifact={onOpenArtifact}
        onOpenTask={onOpenTask}
        onDeleteTask={onDeleteTask}
        onNewTask={onNewTask}
        onTaskToggled={onTaskToggled}
        onOpenCapability={onOpenCapability}
        onUpdated={setDetail}
        onChanged={onChanged}
      />

      <GrowthResolveModal
        open={resolveTarget !== null}
        challenge={resolveTarget}
        onClose={() => setResolveTarget(null)}
        onResolved={handleResolved}
      />

      <GrowthSeasonModal
        open={seasonModal.open}
        season={seasonModal.season}
        onClose={() => setSeasonModal({ open: false, season: null })}
        onSaved={() => {
          // A new season becomes the current one; leave any historical season
          // the user was browsing so the result is visible.
          if (seasonModal.season === null) setSelectedSeasonId(null);
          onChanged();
        }}
      />

      <GrowthSeasonCloseModal
        open={seasonCloseTarget !== null}
        season={seasonCloseTarget}
        onClose={() => setSeasonCloseTarget(null)}
        onSaved={onChanged}
      />

      <ConfirmDialog
        open={deletingChallenge !== null}
        message={t["growth.deleteChallengeConfirm"]}
        onConfirm={removeChallenge}
        onClose={() => setDeletingChallenge(null)}
      />
    </div>
  );
}
