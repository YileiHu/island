import { usePageScroll } from "../../lib/workspace/usePageScroll";
import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Flag,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Trash2,
  Trophy,
} from "lucide-react";
import Button from "../Button";
import { ToolbarEditButton } from "../ToolbarControls";
import DashedCard from "../DashedCard";
import ItemRow from "../ItemRow";
import { useElementSize } from "../useElementSize";
import GrowthSectionHeading from "./GrowthSectionHeading";
import SelectButton from "../SelectButton";
import SortableList from "../SortableList";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import ConfirmDialog from "../ConfirmDialog";
import GrowthEmptyGuide from "./GrowthEmptyGuide";
import { useT } from "../../i18n";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { growthTabId, makeGrowthTab } from "../../lib/workspace/types";
import { useToast } from "../../lib/toast";
import {
  artifactDateForSeason,
  currentGrowthSeason,
  defaultGrowthSeason,
  seasonEnded,
  plainTextExcerpt,
  seasonArtifacts as seasonArtifactsFor,
  seasonOrdinalOf,
  seasonTimeline,
  splitSeasonTitle,
} from "../../lib/growth";
import GrowthSeasonRankCard from "./GrowthSeasonRankCard";
import { GrowthColumns } from "./GrowthDetailLayout";
import GrowthRankActivity from "./GrowthRankActivity";
import GrowthGradeMark, { quietGrade } from "./GrowthGradeMark";
import { ChallengeStatusIcon } from "./GrowthBadges";
import GrowthArtifactCard from "./GrowthArtifactCard";
import type {
  GrowthArtifact,
  GrowthChallenge,
  GrowthSeason,
} from "../../shared/models";
import type { GrowthArtifactDefaults } from "./types";
import { CHALLENGE_STATUS_KEYS } from "./labels";
import GrowthSeasonModal from "./GrowthSeasonModal";

const columns = "grid grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_4rem_4.5rem_6rem] items-center gap-4";

function SeasonAdd({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <DashedCard
      shape="card"
      onClick={onClick}
      label={label}
      className="flex min-h-20 w-full items-center justify-center gap-2 px-3 py-4 text-control text-tertiary hover:text-primary"
    >
      <Plus size={16} />
      {label}
    </DashedCard>
  );
}

function SeasonSummary({ text }: { text: string }) {
  const { t } = useT();
  const body = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);

  useLayoutEffect(() => {
    const element = body.current;
    if (!element) return;
    const measure = () => {
      if (!element.clientWidth) return;
      const line = parseFloat(getComputedStyle(element).lineHeight);
      setLong(element.scrollHeight > 4 * line + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text]);

  return (
    <section className="max-w-[760px]">
      <GrowthSectionHeading title={t["growth.seasonOutcomeLabel"]} />
      <p
        ref={body}
        className={`whitespace-pre-wrap break-words text-body leading-relaxed text-secondary ${expanded ? "" : "line-clamp-4"}`}
      >
        {text}
      </p>
      {long && (
        <Button
          variant="ghost"
          size="xs"
          className="-ml-3 mt-1"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {expanded ? t["growth.summaryCollapse"] : t["growth.summaryExpand"]}
        </Button>
      )}
    </section>
  );
}

interface Props {
  seasons: GrowthSeason[];
  challenges: GrowthChallenge[];
  artifacts: GrowthArtifact[];
  selectedSeasonId: number | null;
  onSelectSeason: (id: number) => void;
  onChanged: () => void;
  onOpenChallenge: (challenge: GrowthChallenge) => void;
  onEditChallenge: (challenge: GrowthChallenge | null, capabilityId?: number | null, template?: GrowthChallenge) => void;
  onResolve: (challenge: GrowthChallenge) => void;
  onOpenArtifact: (artifact: GrowthArtifact) => void;
  onEditArtifact: (artifact: GrowthArtifact) => void;
  onNewArtifact: (defaults?: GrowthArtifactDefaults) => void;
  onDeleteArtifact: (artifact: GrowthArtifact) => void;
}

export default function GrowthChallengeBoard({
  seasons,
  challenges,
  artifacts,
  selectedSeasonId,
  onSelectSeason,
  onChanged,
  onOpenChallenge,
  onEditChallenge,
  onResolve,
  onOpenArtifact,
  onEditArtifact,
  onNewArtifact,
  onDeleteArtifact,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const splitMenu = useSplitMenu();
  const [seasonModal, setSeasonModal] = useState<{ open: boolean; season: GrowthSeason | null }>({
    open: false,
    season: null,
  });
  const { openDocumentIds, prepareClose, invalidateDocs } = useWorkspace();
  const [deletingChallenge, setDeletingChallenge] = useState<GrowthChallenge | null>(null);

  // Drag order shown until the refetch lands, so the row does not snap back.
  const [pendingOrder, setPendingOrder] = useState<{
    seasonId: number;
    ids: number[];
    source: GrowthChallenge[];
  } | null>(null);

  const seasonHistory = useMemo(() => seasonTimeline(seasons), [seasons]);
  const currentSeason = useMemo(
    () => currentGrowthSeason(seasons),
    [seasons],
  );
  // Picking a season keeps its rank hero (and memory) on screen even after it ends.
  const activeSeason = useMemo(
    () =>
      seasons.find((season) => season.id === selectedSeasonId) ??
      defaultGrowthSeason(seasons),
    [seasons, selectedSeasonId],
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  usePageScroll(scrollRef, activeSeason ? "season:" + activeSeason.id : null);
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
        .map((season, index) => {
          const { code, name } = splitSeasonTitle(season.title, index + 1);
          return { value: String(season.id), label: name === code ? code : `${code} · ${name}` };
        })
        .reverse(),
    [seasonHistory],
  );
  const [listRef, { width: listWidth }] = useElementSize<HTMLElement>();
  const wide = listWidth >= 700;
  const stacked = listWidth < 360;
  const seasonSettled = activeSeason !== null && seasonEnded(activeSeason);
  const summary = activeSeason?.outcome.trim() ?? "";
  const counts = { open: 0, passed: 0, failed: 0, abandoned: 0, expired: 0 };
  for (const item of seasonChallenges) counts[item.status]++;
  const stats = [
    !seasonSettled && t["growth.challengeOpenCount"].replace("{count}", String(counts.open)),
    t["growth.challengePassedCount"].replace("{count}", String(counts.passed)),
    seasonSettled && counts.failed > 0 && t["growth.challengeFailedCount"].replace("{count}", String(counts.failed)),
    counts.expired > 0 && t["growth.challengeExpiredCount"].replace("{count}", String(counts.expired)),
    seasonSettled && counts.abandoned > 0 && t["growth.challengeAbandonedCount"].replace("{count}", String(counts.abandoned)),
  ].filter(Boolean).join(" · ");
  const workCounts = useMemo(() => {
    const result = new Map<number, number>();
    for (const { challengeId } of artifacts) {
      if (challengeId != null) result.set(challengeId, (result.get(challengeId) ?? 0) + 1);
    }
    return result;
  }, [artifacts]);
  const addChallenge = () => {
    if (activeSeason && !seasonSettled) onEditChallenge(null);
  };
  const addWork = useCallback(() => {
    onNewArtifact({ createdOn: artifactDateForSeason(activeSeason) });
  }, [onNewArtifact, activeSeason]);

  // Dragging inside the "open" filter must not move the hidden resolved rows:
  // re-insert the visible order into the full season list at the same slots.
  const reorderChallenges = (from: number, to: number) => {
    if (from === to || !activeSeason) return;
    const nextSeason = [...orderedSeasonChallenges];
    const [moved] = nextSeason.splice(from, 1);
    if (!moved) return;
    nextSeason.splice(to, 0, moved);
    const ids = nextSeason.map((item) => item.id);
    // Paint the new order before the network round-trip; the effect above
    // clears it as soon as the refreshed parent snapshot arrives.
    setPendingOrder({ seasonId: activeSeason.id, ids, source: challenges });
    void window.desktop
      .reorderGrowthChallenges(ids)
      .then(() => onChanged())
      .catch(() => {
        setPendingOrder(null);
        showToast(t["common.actionFailed"], "error");
      });
  };

  // Season actions live in the module toolbar; the board owns them because it
  // owns the selected season. GrowthView merges this into its own contribution.
  const seasonToolbarContribution = useMemo(() => ({
    controls: seasons.length > 1 && (
      <SelectButton
        className="w-48 shrink-0"
        variant="pill"
        align="right"
        keyboard
        value={String(activeSeason?.id ?? "")}
        options={seasonSelectOptions}
        onChange={(value) => onSelectSeason(Number(value))}
        placeholder={t["growth.season.switcher"]}
        ariaLabel={t["growth.season.switcher"]}
      />
    ),
    actions: activeSeason && (
      <ToolbarEditButton label={t["growth.editSeason"]}
        onClick={() => setSeasonModal({ open: true, season: activeSeason })} />
    ),
  }), [activeSeason, onSelectSeason, seasonSelectOptions, seasons.length, t]);
  useToolbarContribution("growth:challenge-actions", seasonToolbarContribution);

  const removeChallenge = async () => {
    if (!deletingChallenge) return;
    try {
      const id = growthTabId("challenge", deletingChallenge.id);
      if (openDocumentIds.has(id) && !await prepareClose([id])) return;
      await window.desktop.deleteGrowthChallenge(deletingChallenge.id);
      invalidateDocs([id]);
      onChanged();
      setDeletingChallenge(null);
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  };

  const content = activeSeason && (
    <div className="space-y-8">
      <GrowthSeasonRankCard key={activeSeason.id} season={activeSeason} ordinal={seasonOrdinal} />
      <GrowthColumns season aside={activeSeason.rank && (
        <GrowthRankActivity key={activeSeason.id} season={activeSeason} rank={activeSeason.rank} />
      )}>
        {seasonSettled && !summary && (
          <Button variant="ghost" size="sm" onClick={() => setSeasonModal({ open: true, season: activeSeason })}>
            <Pencil size={14} />{t["growth.writeSeasonSummary"]}
          </Button>
        )}
        {summary && <SeasonSummary key={activeSeason.id} text={summary} />}
        <section ref={listRef}>
          <GrowthSectionHeading
            title={t["growth.challenges"]}
            count={seasonChallenges.length}
            add={seasonSettled ? undefined : { label: t["growth.addChallenge"], onClick: addChallenge }}
          >
            {seasonChallenges.length > 0 && (
              <span className="text-caption tabular-nums text-tertiary">{stats}</span>
            )}
          </GrowthSectionHeading>
          {wide && seasonChallenges.length > 0 && (
            <ItemRow
              title={
                <span className={`${columns} text-caption text-tertiary`}>
                  <span>{t["growth.challengeTitle"]}</span>
                  <span>{t["growth.challengeCapability"]}</span>
                  <span className="text-center">{t["growth.artifacts"]}</span>
                  <span className="text-center">{t["growth.challengeDifficulty"]}</span>
                  <span className="text-right">{t["growth.status"]}</span>
                </span>
              }
            />
          )}
          {seasonChallenges.length === 0 ? (
            !seasonSettled && <SeasonAdd label={t["growth.addChallenge"]} onClick={addChallenge} />
          ) : (
            <SortableList
              className="motion-stagger"
              items={orderedSeasonChallenges}
              itemId={(challenge) => String(challenge.id)}
              onReorder={reorderChallenges}
              renderItem={(challenge) => {
                const works = workCounts.get(challenge.id) ?? 0;
                const title = (
                  <span className={challenge.status === "open" ? "truncate font-medium" : "truncate text-secondary"}>
                    {challenge.title}
                  </span>
                );
                const grade = (
                  <GrowthGradeMark level={challenge.difficultyLevel} className={quietGrade} title={t["growth.challengeDifficulty"]} />
                );
                const status = (
                  <span className="inline-flex items-center justify-end gap-1.5 text-caption text-secondary">
                    <ChallengeStatusIcon value={challenge.status} />
                    {t[CHALLENGE_STATUS_KEYS[challenge.status]]}
                  </span>
                );
                const challengeMeta = (
                  <span className={stacked ? "flex flex-wrap items-center gap-3" : "grid shrink-0 grid-cols-[2.5rem_6rem] items-center"}>
                    <span className="flex justify-center">{grade}</span>
                    {status}
                  </span>
                );
                return (
                  <ItemRow
                    onPrimaryClick={() => onOpenChallenge(challenge)}
                    tooltip={
                      challenge.description.trim() || plainTextExcerpt(challenge.body, 100) || undefined
                    }
                    className={wide ? "min-h-10" : "min-h-14"}
                    title={wide ? (
                      <span className={columns}>
                        {title}
                        <span className="truncate text-control text-secondary">{challenge.capabilityName || "—"}</span>
                        <span className="text-center text-control tabular-nums text-secondary">{works || "—"}</span>
                        <span className="flex justify-center">{grade}</span>
                        {status}
                      </span>
                    ) : (
                      <span className="flex min-w-0 flex-col gap-1">
                        {title}
                        {(stacked || challenge.capabilityName || works > 0) && (
                          <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-caption text-tertiary">
                            {challenge.capabilityName && <span className="truncate">{challenge.capabilityName}</span>}
                            {works > 0 && (
                              <span className="shrink-0 tabular-nums">
                                {t["growth.challengeWorkCount"].replace("{count}", String(works))}
                              </span>
                            )}
                            {stacked && challengeMeta}
                          </span>
                        )}
                      </span>
                    )}
                    meta={!wide && !stacked && challengeMeta}
                    menuItems={[
                      ...splitMenu(makeGrowthTab("challenge", challenge.id, challenge.createdAt, challenge.title)),
                      ...(challenge.status === "expired" && currentSeason ? [{
                        label: t["growth.continueChallenge"],
                        icon: <Plus size={14} />,
                        onClick: () => onEditChallenge(null, challenge.capabilityId, challenge),
                      }] : []),
                      ...(challenge.status === "open" ? [{
                        label: t["growth.challengeResolve"],
                        icon: <Flag size={14} />,
                        onClick: () => onResolve(challenge),
                      }] : []),
                      {
                        label: t["growth.edit"],
                        icon: <Pencil size={14} />,
                        onClick: () => onEditChallenge(challenge),
                      },
                      {
                        label: t["menu.delete"],
                        icon: <Trash2 size={14} />,
                        danger: true,
                        onClick: () => setDeletingChallenge(challenge),
                      },
                    ]}
                  />
                );
              }}
              renderOverlay={(challenge) => (
                <div className="flex items-center gap-2 px-2 py-1.5 text-body text-primary">
                  <span className="truncate">{challenge.title}</span>
                  <GrowthGradeMark
                    level={challenge.difficultyLevel}
                    title={t["growth.challengeDifficulty"]}
                    className={`ml-auto ${quietGrade}`}
                  />
                </div>
              )}
            />
          )}
        </section>

        <section>
          <GrowthSectionHeading
            title={t["growth.artifacts"]}
            count={seasonArtifacts.length}
            add={{ label: t["growth.newArtifact"], onClick: addWork }}
          />
          {seasonArtifacts.length === 0 ? (
            <SeasonAdd label={t["growth.newArtifact"]} onClick={addWork} />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,232px),1fr))] gap-x-5 gap-y-6">
              {seasonArtifacts.map((artifact) => (
                <GrowthArtifactCard
                  key={artifact.id}
                  artifact={artifact}
                  onOpen={onOpenArtifact}
                  onEdit={onEditArtifact}
                  onDelete={onDeleteArtifact}
                />
              ))}
            </div>
          )}
        </section>
      </GrowthColumns>
    </div>
  );

  return (
    <div ref={scrollRef} className="mx-auto h-full w-full max-w-screen-2xl overflow-y-auto px-[clamp(16px,3%,44px)] py-6 [scrollbar-gutter:stable]">
      {content ?? (
        <GrowthEmptyGuide
          center
          icon={<Trophy size={24} />}
          eyebrow={t["growth.guide.eyebrow"]}
          title={t["growth.seasonEmpty"]}
        />
      )}

      <GrowthSeasonModal
        open={seasonModal.open}
        season={seasonModal.season}
        // Keep the season on close so the dialog still has content while it
        // animates out; only `open` decides visibility.
        onClose={() => setSeasonModal((current) => ({ ...current, open: false }))}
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
