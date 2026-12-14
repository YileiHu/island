import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { makeGrowthTab } from "../../lib/workspace/types";
import { useGrowthMilestone } from "../../lib/useGrowthMilestone";
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import GlowBadge from "../GlowBadge";
import ItemRow from "../ItemRow";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
import SectionCard from "../SectionCard";
import GrowthSectionHeading from "./GrowthSectionHeading";
import { SkeletonRows } from "../Skeleton";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import type {
  GrowthArtifact,
  GrowthCapability,
  GrowthChallenge,
  GrowthDomain,
  GrowthEvidence,
  GrowthInsight,
  GrowthSnapshot,
  GrowthTask,
  GrowthTasksPayload,
} from "../../shared/models";
import { capabilityDisplay, capabilityGap, levelGrade } from "../../lib/growth";
import GrowthGradeMark from "./GrowthGradeMark";
import GrowthDisplayTitle from "./GrowthDisplayTitle";
import GrowthDomainBadge from "./GrowthDomainBadge";
import {
  gradeColor,
  tagColor,
  type TagColorKey,
} from "../../lib/colors";
import { localDateFromStamp, localDateTimeFromStamp } from "../../lib/dates";
import {
  CHALLENGE_STATUS_KEYS,
  EVIDENCE_KIND_KEYS,
  LEVEL_HINT_KEYS,
} from "./labels";
import GrowthDetailLayout, { GrowthTimelineNode } from "./GrowthDetailLayout";
import CapabilityInsights, { insightLabel } from "./CapabilityInsights";
import RelatedArtifacts from "./RelatedArtifacts";
import GrowthTaskRow from "./GrowthTaskRow";
import { useGrowthTaskActions } from "./useGrowthTaskActions";
import type { GrowthTaskDefaults } from "./types";
interface Props {
  capability: GrowthCapability;
  artifacts: GrowthArtifact[];
  onOpenArtifact: (artifact: GrowthArtifact) => void;
  onNewArtifact: () => void;
  domain: GrowthDomain | null;
  onAddEvidence: () => void;
  onChanged: () => void;
  tasks: GrowthTasksPayload;
  challenges: GrowthChallenge[];
  onOpenTask: (task: GrowthTask) => void;
  onDeleteTask: (task: GrowthTask) => void;
  onNewTask: (defaults: GrowthTaskDefaults) => void;
  onOpenChallenge: (challenge: GrowthChallenge) => void;
  onTaskToggled: (task: GrowthTask, action: "completed" | "reopened") => void;
}

function formatStamp(value: string): string {
  return localDateTimeFromStamp(value);
}

export default function GrowthCapabilityDetail({
  artifacts,
  onOpenArtifact,
  onNewArtifact,
  capability,
  domain,
  onAddEvidence,
  onChanged,
  tasks,
  challenges,
  onOpenTask,
  onDeleteTask,
  onNewTask,
  onOpenChallenge,
  onTaskToggled,
}: Props) {
  const { t } = useT();
  const splitMenu = useSplitMenu();
  const showToast = useToast();
  const { togglingIds, toggle } = useGrowthTaskActions(onChanged, onTaskToggled);
  const [evidence, setEvidence] = useState<GrowthEvidence[]>([]);
  const [snapshots, setSnapshots] = useState<GrowthSnapshot[]>([]);
  const [deletingEvidence, setDeletingEvidence] = useState<GrowthEvidence | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const capabilityId = capability.id;
  const [editing, setEditing] = useState<GrowthInsight | null>(null);
  const saveInsights = async (insights: GrowthInsight[]) => {
    try {
      await window.desktop.updateGrowthCapability(capabilityId, { insights, expectedInsights: capability.insights });
      onChanged();
      return true;
    } catch {
      showToast(t["common.saveFailed"], "error");
      onChanged();
      return false;
    }
  };
  const gradeRef = useGrowthMilestone(capability.id, capability.level);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    Promise.all([
      window.desktop.listGrowthEvidence(capabilityId),
      window.desktop.listGrowthSnapshots(capabilityId),
    ])
      .then(([rows, history]) => {
        if (cancelled) return;
        setEvidence(rows);
        setSnapshots(history);
      })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [capabilityId, capability.level, capability.evidenceCount, capability.lastReviewedAt, attempt]);

  const confirmRemoveEvidence = async () => {
    if (!deletingEvidence) return;
    const target = deletingEvidence;
    try {
      await window.desktop.deleteGrowthEvidence(target.id);
      setEvidence((rows) => rows.filter((row) => row.id !== target.id));
      setDeletingEvidence(null);
      onChanged();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  };

  const display = capabilityDisplay(capability);
  const gap = capabilityGap(capability);
  const relatedOpen = tasks.open.filter((task) => task.capability?.id === capability.id);
  const relatedDone = tasks.completed.filter((task) => task.capability?.id === capability.id);
  const relatedCount = relatedOpen.length + relatedDone.length;
  const relatedChallenges = challenges.filter((challenge) => challenge.capabilityId === capability.id);
  const works = artifacts.filter((item) => item.capabilityId === capability.id);
  const openChallenges = relatedChallenges.filter((challenge) => challenge.status === "open");
  const resolvedChallenges = relatedChallenges
    .filter((challenge) => challenge.status !== "open")
    .sort((a, b) => (b.resolvedOn ?? "").localeCompare(a.resolvedOn ?? ""));
  const visibleChallenges = [...openChallenges, ...resolvedChallenges];
  const standards = (
    <section>
      <GrowthSectionHeading title={t["growth.levelStandards"]} />
      {capability.evidenceDefinition && (
        <div className="mb-5 space-y-1.5">
          <span className="block text-control font-semibold text-primary">{t["growth.evidenceDefinition"]}</span>
          <p className="whitespace-pre-wrap break-words text-body font-medium leading-relaxed text-primary">
            {capability.evidenceDefinition}
          </p>
        </div>
      )}
      <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
        {[capability.level, capability.level + 1].map((level) => {
          const hint = LEVEL_HINT_KEYS[level - 1];
          if (!hint) return null;
          return (
            <div key={level} className={level === capability.level ? undefined : "border-l border-line pl-5"}>
              <div className="flex items-baseline gap-2 text-caption text-tertiary">
                {level === capability.level ? t["growth.board.current"] : t["growth.nextLevel"]}
                <GrowthGradeMark level={level} showName />
              </div>
              <p className="mt-1.5 text-control leading-relaxed text-secondary">{t[hint]}</p>
            </div>
          );
        })}
      </div>
    </section>
  );

  type Event = { date: string } & (
    | { kind: "insight"; row: GrowthInsight }
    | { kind: "level"; row: GrowthSnapshot; previous?: number }
    | { kind: "evidence"; row: GrowthEvidence }
    | { kind: "challenge"; row: GrowthChallenge }
    | { kind: "artifact"; row: GrowthArtifact }
  );
  // Day-only records have no reliable intra-day order or shared source ID.
  const events: Event[] = capability.insights.map(row => ({ kind: "insight", row, date: row.date }));
  for (const row of resolvedChallenges) {
    if (row.resolvedOn) events.push({ kind: "challenge", row, date: row.resolvedOn });
  }
  snapshots.forEach((row, i) => events.push({
    kind: "level", row, previous: snapshots[i + 1]?.level, date: localDateFromStamp(row.takenAt),
  }));
  for (const row of evidence) {
    events.push({ kind: "evidence", row, date: row.happenedOn || localDateFromStamp(row.createdAt) });
  }
  for (const row of works) {
    events.push({ kind: "artifact", row, date: row.createdOn || localDateFromStamp(row.createdAt) });
  }
  events.sort((a, b) => b.date.localeCompare(a.date));

  function eventRow(event: Event) {
    const labels = {
      insight: t["growth.insights"],
      level: t["growth.level"],
      evidence: t["growth.evidence"],
      challenge: t["growth.capability.challenges"],
      artifact: t["growth.artifacts"],
    };
    const date = event.date.slice(5).replace("-", ".");
    const leading = (
      <span className="flex shrink-0 items-baseline gap-3 text-caption leading-5 text-tertiary">
        <time dateTime={event.date} title={event.date} className="w-10 tabular-nums">
          {date}
        </time>
        <span className="w-16 truncate" title={labels[event.kind]}>{labels[event.kind]}</span>
      </span>
    );
    if (event.kind === "insight") {
      return (
        <ItemRow
          leading={leading}
          title={insightLabel(event.row)}
          onPrimaryClick={() => setEditing(event.row)}
        />
      );
    }
    if (event.kind === "level") {
      const { row, previous } = event;
      return (
        <ItemRow
          multiline
          leading={leading}
          title={
            <span className="flex flex-col gap-1">
              <span className="flex flex-wrap items-baseline gap-2">
                {previous != null && previous !== row.level && (
                  <><GrowthGradeMark level={previous} />→</>
                )}
                <GrowthGradeMark level={row.level} size="md" showName />
                <time className="ml-auto text-caption tabular-nums text-tertiary">
                  {formatStamp(row.takenAt).slice(11)}
                </time>
              </span>
              {row.note && <span className="text-caption text-secondary">{row.note}</span>}
            </span>
          }
        />
      );
    }
    if (event.kind === "evidence") {
      const { row } = event;
      return (
        <ItemRow
          multiline
          leading={leading}
          title={
            <>
              <span className="block">{row.title}</span>
              {row.detail && <span className="mt-0.5 block text-caption text-tertiary">{row.detail}</span>}
            </>
          }
          meta={<span className="shrink-0 text-caption text-tertiary">{t[EVIDENCE_KIND_KEYS[row.kind]]}</span>}
          menuItems={[{
            label: t["menu.delete"], icon: <Trash2 size={14} />, danger: true,
            onClick: () => setDeletingEvidence(row),
          }]}
        />
      );
    }
    const challenge = event.kind === "challenge";
    return (
      <ItemRow
        leading={leading}
        title={event.row.title}
        tooltip={event.row.title}
        meta={challenge && <span className="shrink-0 text-caption text-secondary">{t[CHALLENGE_STATUS_KEYS[event.row.status]]}</span>}
        menuItems={splitMenu(makeGrowthTab(event.kind, event.row.id, event.row.createdAt, event.row.title))}
        onPrimaryClick={() => challenge ? onOpenChallenge(event.row) : onOpenArtifact(event.row)}
      />
    );
  }

  const grade = levelGrade(capability.level);
  const gradePalette = gradeColor(grade);
  const domainPalette = domain ? tagColor(domain.theme as TagColorKey) : undefined;
  const summaryHeader = (
    <div className="flex min-w-0 flex-[1_1_26rem] items-center gap-5">
      <span ref={gradeRef} className="inline-flex shrink-0">
        <GrowthGradeMark level={capability.level} variant="hero" />
      </span>
      <div className="min-w-0 space-y-2.5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <GrowthDisplayTitle
            as="h2"
            tier="l"
            glowColor={`color-mix(in srgb, ${gradePalette.bar} 28%, transparent)`}
            className="min-w-0 max-w-full break-words text-primary"
            title={capability.name}
          >
            {capability.name}
          </GrowthDisplayTitle>
          <span className="whitespace-nowrap text-control font-medium tabular-nums text-secondary">
            {t["growth.rank.points"].replace("{points}", String(display.score))}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <GrowthDomainBadge color={domainPalette?.name} title={domain?.name} className="max-w-full truncate text-caption">
            {domain?.name ?? t["growth.capability.summary"]}
          </GrowthDomainBadge>
          {display.stale && (
            <GlowBadge tone="warning" intensity={0.45} borderWidth={1.5}>
              {t["growth.staleShort"]}
            </GlowBadge>
          )}
        </div>
      </div>
    </div>
  );

  const summary = (
    <header className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
      {summaryHeader}
      <div className="max-w-full space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-control text-tertiary">
          <span className="inline-flex items-baseline gap-2">
            {t["growth.target"]}
            {capability.targetLevel === null
              ? t["growth.targetNone"]
              : <GrowthGradeMark level={capability.targetLevel} size="md" showName />}
          </span>
          {gap !== null && (
            <span className="inline-flex items-baseline gap-1.5">
              {t["growth.gap"]}
              <span className="font-medium tabular-nums text-primary">{gap > 0 ? `+${gap}` : gap}</span>
            </span>
          )}
        </div>
        {capability.targetLevel !== null && capability.targetDate && (
          <div className="flex items-baseline gap-2 text-caption text-tertiary">
            {t["growth.targetDate"]}
            <time className="tabular-nums text-secondary">{capability.targetDate}</time>
          </div>
        )}
      </div>
    </header>
  );

  const challengesList = (
    <SectionCard
      title={t["growth.capability.challenges"]}
      count={relatedChallenges.length}
      className="flex min-h-0 min-w-0 flex-col"
      bodyClassName="px-2 pb-2"
    >
      {visibleChallenges.length === 0 ? (
        <EmptyState size="card" text={t["growth.capability.noChallenges"]} />
      ) : (
        <div>
          {visibleChallenges.map((challenge) => (
            <ItemRow
              key={challenge.id}
              menuItems={splitMenu(makeGrowthTab("challenge", challenge.id, challenge.createdAt, challenge.title))}
              onPrimaryClick={() => onOpenChallenge(challenge)}
              leading={
                <GrowthGradeMark
                  level={challenge.difficultyLevel}
                  variant="chip"
                  title={t["growth.challengeDifficulty"]}
                />
              }
              multiline
              tooltip={challenge.title}
              title={
                <>
                  <span className={`break-words ${challenge.status === "open" ? "text-primary" : "text-secondary"}`}>
                    {challenge.title}
                  </span>
                  <span className="mt-0.5 block text-caption tabular-nums text-tertiary">
                    {t[CHALLENGE_STATUS_KEYS[challenge.status]]}
                    {challenge.resolvedOn ? ` · ${challenge.resolvedOn}` : ""}
                  </span>
                </>
              }
            />
          ))}
        </div>
      )}
    </SectionCard>
  );

  const tasksList = (
    <SectionCard
      title={t["growth.tasks.related"]}
      count={relatedCount ? `${relatedDone.length} / ${relatedCount}` : 0}
      className="flex min-h-0 min-w-0 flex-col"
      bodyClassName="px-2 pb-2"
      headerActions={
        <Button
          variant="ghost"
          size="icon-xs"
          title={t["growth.tasks.new"]}
          aria-label={t["growth.tasks.new"]}
          onClick={() => onNewTask({ capabilityId: capability.id })}
        >
          <Plus size={14} />
        </Button>
      }
    >
      {relatedCount === 0 ? (
        <EmptyState size="card" text={t["growth.tasks.relatedEmpty"]} />
      ) : (
        <div>
          {[...relatedOpen, ...relatedDone].map((task) => (
            <GrowthTaskRow
              key={task.id}
              task={task}
              showCompletedDate
              toggling={togglingIds.has(task.id)}
              onOpen={() => onOpenTask(task)}
              onToggle={() => void toggle(task)}
              onDelete={() => onDeleteTask(task)}
            />
          ))}
        </div>
      )}
    </SectionCard>
  );

  const timeline = (
    <section>
      <GrowthSectionHeading title={t["growth.timelineHeading"]} count={loading || failed ? undefined : events.length}>
        <Button variant="ghost" size="xs" onClick={onAddEvidence}>
          <Plus size={14} />{t["growth.addEvidence"]}
        </Button>
      </GrowthSectionHeading>
      <div className="mb-3 flex flex-wrap gap-x-4 text-caption tabular-nums text-tertiary">
        <span>{t["growth.evidence"]} · {capability.evidenceCount}</span>
        {capability.lastEvidenceAt && (
          <span>{t["growth.lastEvidence"]} · {localDateFromStamp(capability.lastEvidenceAt)}</span>
        )}
      </div>
      {loading && !snapshots.length && !evidence.length ? (
        <SkeletonRows count={3} />
      ) : events.length === 0 ? failed ? null : (
        <EmptyState size="card" text={t["growth.emptyTimeline"]} />
      ) : (
        <ol className="pl-1">
          {events.map((event, i) => {
            const year = event.date.slice(0, 4);
            const startsYear = year !== events[i - 1]?.date.slice(0, 4);
            return (
              <li key={`${event.kind}-${event.row.id}`} className="relative">
                {startsYear && (
                  <div className="relative pb-1 pl-5 pt-2 text-caption font-medium tabular-nums text-secondary">
                    {i > 0 && <span aria-hidden className="absolute inset-y-0 left-0 w-px bg-strong/70" />}
                    {year}
                  </div>
                )}
                <GrowthTimelineNode index={i} count={events.length}>
                  {eventRow(event)}
                </GrowthTimelineNode>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );

  return (
    <>
      <GrowthDetailLayout
        heading={summary}
        aside={(
          <>
            {challengesList}
            {tasksList}
            <RelatedArtifacts title={t["growth.artifacts"]} items={works} onOpen={onOpenArtifact} onCreate={onNewArtifact} />
          </>
        )}
      >
        {failed && (
          <RetryNotice message={t["growth.historyFailed"]} onRetry={() => { setLoading(true); setAttempt((value) => value + 1); }} />
        )}
        <div className="space-y-8">
          <CapabilityInsights entries={capability.insights} editing={editing} onEdit={setEditing} onSave={saveInsights} />
          {standards}
          {timeline}
        </div>
      </GrowthDetailLayout>

      <ConfirmDialog
        open={deletingEvidence !== null}
        message={t["growth.deleteEvidenceConfirm"]}
        onConfirm={confirmRemoveEvidence}
        onClose={() => setDeletingEvidence(null)}
      />
    </>
  );
}
