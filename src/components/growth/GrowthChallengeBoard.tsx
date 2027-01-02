import { scrollBehavior } from "../../lib/motion";
import { querySeason } from "../../lib/objectViews";
import { useObjectActions } from "../../lib/useObjectActions";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  Flag,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  ScrollText,
  Trash2,
  Trophy,
  Mountain,
} from "lucide-react";
import Button from "../Button";
import Collapse from "../Collapse";
import EmptyState from "../EmptyState";
import { CompassDial } from "../IslandBrand";
import { ToolbarGroup, ToolbarPropertiesButton } from "../ToolbarControls";
import DashedCard from "../DashedCard";
import ItemRow from "../ItemRow";
import { useElementSize } from "../useElementSize";
import GrowthSectionHeading from "./GrowthSectionHeading";
import SortableList from "../SortableList";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import ConfirmDialog from "../ConfirmDialog";
import { useT } from "../../i18n";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { growthTabId } from "../../lib/workspace/types";
import { useToast } from "../../lib/toast";
import {
  artifactDateForSeason,
  currentGrowthSeason,
  seasonEnded,
  plainTextExcerpt,
  seasonTimeline,
} from "../../lib/growth";
import GrowthSeasonRankCard from "./GrowthSeasonRankCard";
import GrowthMedalCase from "./GrowthMedalCase";
import GrowthRankGuideModal from "./GrowthRankGuideModal";
import GrowthRankActivity from "./GrowthRankActivity";
import GrowthBoard from "./GrowthBoard";
import desk from "../Desk.module.css";
import styles from "./ExpeditionBoard.module.css";
import GrowthGradeMark, { quietGrade } from "./GrowthGradeMark";
import { ChallengeStatusIcon } from "./GrowthBadges";
import GrowthArtifactCard from "./GrowthArtifactCard";
import type {
  GrowthArtifact,
  GrowthCapability,
  GrowthDomain,
  GrowthChallenge,
  GrowthSeason,
} from "../../shared/models";
import type { GrowthArtifactDefaults } from "./types";
import { CHALLENGE_STATUS_KEYS } from "./labels";
import GrowthSeasonModal from "./GrowthSeasonModal";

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
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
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
  domains,
  capabilities,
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
  const { recordMenu } = useObjectActions();
  const { t, lang } = useT();
  const showToast = useToast();
  const [seasonModal, setSeasonModal] = useState<{ open: boolean; season: GrowthSeason | null }>({
    open: false,
    season: null,
  });
  const { openDocumentIds, prepareClose, invalidateDocs } = useWorkspace();
  const [deletingChallenge, setDeletingChallenge] = useState<GrowthChallenge | null>(null);
  const [medalCaseOpen, setMedalCaseOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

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
  const { activeSeason, seasonChallenges, seasonArtifacts } = useMemo(
    () => querySeason({ seasons, challenges, artifacts }, selectedSeasonId),
    [seasons, challenges, artifacts, selectedSeasonId],
  );
  const survey = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  usePageScroll(scrollRef, activeSeason ? "season:" + activeSeason.uid : null);
  const activityButton = useRef<HTMLButtonElement>(null);
  const ledger = useRef<HTMLElement>(null);
  const ledgerId = useId();
  const [activitySeason, setActivitySeason] = useState<number | null>(null);
  const activityOpen = !!activeSeason?.rank && activitySeason === activeSeason.id;
  useLayoutEffect(() => {
    if (!activityOpen) {
      setActivitySeason(null);
      return;
    }
    ledger.current?.focus({ preventScroll: true });
  }, [activityOpen]);
  // Wait for the paper to unfold before scrolling to its final position.
  const revealActivity = useCallback(() => {
    const panel = ledger.current;
    const viewport = scrollRef.current;
    if (panel && viewport && panel.getBoundingClientRect().top + 160 > viewport.getBoundingClientRect().bottom) {
      panel.scrollIntoView({ block: "start", behavior: scrollBehavior() });
    }
  }, []);
  const closeActivity = () => {
    setActivitySeason(null);
    activityButton.current?.focus();
  };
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
  const seasonOrdinal = activeSeason ? seasonHistory.indexOf(activeSeason) + 1 : 0;
  const [layoutRef, { width }] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const stacked = width < 840;
  const seasonSettled = activeSeason !== null && seasonEnded(activeSeason);
  const canAddChallenge = activeSeason !== null && activeSeason.id === currentSeason?.id && !seasonSettled;
  const summary = activeSeason?.outcome.trim() ?? "";
  const passed = seasonChallenges.filter(item => item.status === "passed").length;
  const workCounts = useMemo(() => {
    const result = new Map<number, number>();
    for (const { challengeId } of artifacts) {
      if (challengeId != null) result.set(challengeId, (result.get(challengeId) ?? 0) + 1);
    }
    return result;
  }, [artifacts]);
  const addChallenge = () => {
    if (canAddChallenge) onEditChallenge(null);
  };
  const addWork = useCallback(() => {
    onNewArtifact({ createdOn: artifactDateForSeason(activeSeason) });
  }, [onNewArtifact, activeSeason]);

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

  const editSeason = () => {
    if (activeSeason) setSeasonModal({ open: true, season: activeSeason });
  };

  const seasonToolbarContribution = useMemo(() => ({
    actions: (
      <>
        {activeSeason && currentSeason && activeSeason.id !== currentSeason.id && (
          <Button variant="ghost" size="xs" onClick={() => onSelectSeason(currentSeason.id)}>
            <CalendarDays size={15} />{t["sidebar.currentSeason"]}
          </Button>
        )}
        <ToolbarGroup>
          {activeSeason && <ToolbarPropertiesButton target={{ ref: { kind: "season", uid: activeSeason.uid } }} />}
          <Button variant="ghost" size="icon-sm" aria-haspopup="dialog"
            title={t["growth.rankGuide.open"]} onClick={() => setGuideOpen(true)}>
            <ScrollText aria-hidden size={16} />
          </Button>
        </ToolbarGroup>
      </>
    ),
    trailing: stacked && (
      <Button variant="ghost" size="xs" onClick={() => {
        survey.current?.focus({ preventScroll: true });
        survey.current?.scrollIntoView({ block: "start", behavior: scrollBehavior() });
      }}>
        <Mountain size={15} />{t["growth.view.capabilities"]}
      </Button>
    ),
  }), [activeSeason, currentSeason, onSelectSeason, stacked, t]);
  useToolbarContribution("growth:challenge-actions", seasonToolbarContribution);

  const removeChallenge = async () => {
    if (!deletingChallenge) return;
    try {
      const id = growthTabId("challenge", deletingChallenge.uid);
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

  const records = activeSeason && (
    <div className="min-w-0 space-y-6">
      {(summary || seasonSettled) && (
        <div className={`${desk.stock} ${styles.note} ${styles.memo}`}>
          {summary ? <SeasonSummary key={activeSeason.id} text={summary} /> : (
            <Button variant="ghost" size="sm" onClick={editSeason}>
              <Pencil size={14} />{t["growth.writeSeasonSummary"]}
            </Button>
          )}
        </div>
      )}
      <section className={`${desk.stock} ${styles.note}`}>
        <span aria-hidden className={styles.pin} />
        <GrowthSectionHeading
          title={t["growth.challenges"]}
          count={seasonChallenges.length ? t["growth.board.passed"]
            .replace("{passed}", String(passed)).replace("{total}", String(seasonChallenges.length)) : undefined}
          add={canAddChallenge ? { label: t["growth.addChallenge"], onClick: addChallenge } : undefined}
        />
        {seasonChallenges.length === 0 ? (
          canAddChallenge ? <SeasonAdd label={t["growth.addChallenge"]} onClick={addChallenge} />
            : <EmptyState size="card" text={t["growth.capability.noChallenges"]} />
        ) : (
          <SortableList
            interactiveChildren
            items={orderedSeasonChallenges}
            itemId={(challenge) => String(challenge.id)}
            onReorder={reorderChallenges}
            renderItem={(challenge) => {
              const works = workCounts.get(challenge.id) ?? 0;
              const status = t[CHALLENGE_STATUS_KEYS[challenge.status]];
              const meta = [
                challenge.capabilityName,
                works > 0 && t["growth.challengeWorkCount"].replace("{count}", String(works)),
              ].filter(Boolean).join(" · ");
              return (
                <ItemRow
                  onPrimaryClick={() => onOpenChallenge(challenge)}
                  tooltip={[challenge.title, status, meta,
                    plainTextExcerpt(challenge.description, 100) || plainTextExcerpt(challenge.body, 100),
                  ].filter(Boolean).join("\n")}
                  className="min-h-11"
                  leading={<span aria-label={status} role="img" data-tooltip={status}><ChallengeStatusIcon value={challenge.status} /></span>}
                  title={(
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className={challenge.status === "open" ? "truncate font-medium" : "truncate text-secondary"}>
                        {challenge.title}
                      </span>
                      {meta && <span className="truncate text-caption text-tertiary">{meta}</span>}
                    </span>
                  )}
                  meta={<GrowthGradeMark level={challenge.difficultyLevel} title={t["growth.challengeDifficulty"]} size="md" />}
                  menuItems={recordMenu("challenge", challenge, [
                    {
                      label: t["menu.edit"],
                      icon: <Pencil size={14} />,
                      onClick: () => onEditChallenge(challenge),
                    },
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
                  ], {
                    label: t["menu.delete"],
                    icon: <Trash2 size={14} />,
                    danger: true,
                    onClick: () => setDeletingChallenge(challenge),
                  })}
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
          count={seasonArtifacts.length || undefined}
          add={{ label: t["growth.newArtifact"], onClick: addWork }}
        />
        {seasonArtifacts.length === 0 ? (
          <SeasonAdd label={t["growth.newArtifact"]} onClick={addWork} />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-x-5 gap-y-7 pt-2">
            {seasonArtifacts.map(artifact => (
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
    </div>
  );

  return (
    <div className={`${styles.board} relative flex min-h-0 flex-1`}>
      <div ref={scrollRef} className="relative w-full overflow-y-auto [scrollbar-gutter:stable]">
        <div className={`mx-auto max-w-screen-2xl px-[clamp(16px,3%,48px)] pb-10 ${activeSeason ? "" : "pt-6"}`}>
          {activeSeason && (
            <GrowthSeasonRankCard key={`rank-${activeSeason.id}`} season={activeSeason} ordinal={seasonOrdinal}
              onOpenCase={() => setMedalCaseOpen(true)}
              onEdit={editSeason}
              activityOpen={activityOpen}
              activityTrigger={
                <Button ref={activityButton} variant="plain" size="xs" className={styles.activity}
                  aria-expanded={activityOpen} aria-controls={activityOpen ? ledgerId : undefined}
                  onClick={() => setActivitySeason(activityOpen ? null : activeSeason.id)}>
                  <CompassDial className={styles.dial} needleClassName={styles.needle} />
                  <span lang={lang} className="inline-flex items-center gap-1">
                    {t["growth.activity.title"]}
                    <ChevronDown size={13} className={`transition-transform duration-base motion-reduce:transition-none ${activityOpen ? "rotate-180" : ""}`} />
                  </span>
                </Button>
              }
            />
          )}
          {activeSeason?.rank && (
            <Collapse key={`activity-${activeSeason.id}`} open={activityOpen} unmountOnExit revealOverflow onEntered={revealActivity}
              innerClassName={`overflow-clip transition-opacity duration-base motion-reduce:transition-none ${activityOpen ? "opacity-100" : "opacity-0"}`}>
              <section ref={ledger} id={ledgerId} tabIndex={-1} aria-label={t["growth.activity.title"]}
                className={`${desk.stock} ${styles.note} mb-7 min-w-0 scroll-mt-6 focus-visible:outline-accent`}
                onKeyDown={event => {
                  if (event.key === "Escape" && !event.defaultPrevented && event.currentTarget.contains(event.target as Node)) {
                    event.stopPropagation();
                    closeActivity();
                  }
                }}>
                <span aria-hidden className={styles.pin} />
                <GrowthRankActivity season={activeSeason} rank={activeSeason.rank} compact={width < 680} onClose={closeActivity} />
              </section>
            </Collapse>
          )}
          <div ref={layoutRef} className={`grid items-start gap-7 ${stacked
            ? "grid-cols-1" : "grid-cols-[minmax(0,1.35fr)_minmax(370px,1fr)]"}`}>
            {records ?? (
              <div className="flex min-h-60 flex-col">
                <EmptyState
                  size="module"
                  fill
                  icon={<Trophy size={32} className="text-faint" />}
                  title={t["growth.seasonEmpty"]}
                  description={t["growth.seasonEmptyHint"]}
                />
              </div>
            )}
            <section ref={survey} tabIndex={-1} aria-label={t["growth.board.register"]}
              className={`${desk.stock} ${styles.note} ${styles.map} min-w-0 scroll-mt-6 focus-visible:outline-accent`}>
              <span aria-hidden className={styles.pin} />
              <GrowthBoard domains={domains} capabilities={capabilities} season={activeSeason} />
            </section>
          </div>
        </div>
      </div>
      <GrowthRankGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
      <GrowthMedalCase
        open={medalCaseOpen}
        history={seasonHistory}
        currentId={currentSeason?.id}
        selectedId={activeSeason?.id}
        onClose={() => setMedalCaseOpen(false)}
        onSelectSeason={onSelectSeason}
      />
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
