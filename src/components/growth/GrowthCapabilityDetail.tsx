import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { makeGrowthTab } from "../../lib/workspace/types";
import { useGrowthMilestone } from "../../lib/useGrowthMilestone";
import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import ConfirmDialog from "../ConfirmDialog";
import GlowBadge from "../GlowBadge";
import ItemRow from "../ItemRow";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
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
import { capabilityDisplay, capabilityGap, LEVEL_GRADES, levelGrade, levelIndex } from "../../lib/growth";
import { seasonTitleStyle } from "../../lib/displayTitle";
import GrowthGradeMark, { quietGrade } from "./GrowthGradeMark";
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
  LEVEL_NAME_KEYS,
} from "./labels";
import GrowthDetailLayout, { GrowthDetailHeading, GrowthDetailFacts, DetailFact, RelatedCard, GrowthTimelineLabel, GrowthTimelineNode } from "./GrowthDetailLayout";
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
  onNewChallenge: () => void;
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
  onNewChallenge,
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
    <>
      <div className="grid gap-x-6 gap-y-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
        {[capability.level, capability.level + 1].map((level) => {
          const hint = LEVEL_HINT_KEYS[level - 1];
          if (!hint) return null;
          return (
            <div key={level}>
              <div className="flex flex-wrap items-baseline gap-2 text-caption text-tertiary">
                {level === capability.level ? t["growth.currentLevel"] : t["growth.nextLevel"]}
                <GrowthGradeMark level={level} className={quietGrade} showName />
              </div>
              <p className="mt-1 text-caption leading-relaxed text-secondary">{t[hint]}</p>
            </div>
          );
        })}
      </div>
      {capability.evidenceDefinition.trim() && (
        <section>
          <GrowthSectionHeading title={t["growth.levelStandards"]} />
          <p className="whitespace-pre-wrap break-words text-body font-medium leading-relaxed text-primary">
            {capability.evidenceDefinition}
          </p>
        </section>
      )}
    </>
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
        <time dateTime={event.date} data-tooltip={event.date} className="w-10 tabular-nums">
          {date}
        </time>
        <span className="w-16 truncate" data-tooltip={labels[event.kind]}>{labels[event.kind]}</span>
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
                  <><GrowthGradeMark level={previous} className={quietGrade} />→</>
                )}
                <GrowthGradeMark level={row.level} className={quietGrade} size="md" showName />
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
  const summary = (
    <GrowthDetailHeading
      level={capability.level}
      gradeRef={gradeRef}
      gradePalette={gradePalette}
      label={t[LEVEL_NAME_KEYS[levelIndex(capability.level)]]}
      title={capability.name}
      badge={(
        <>
          <GrowthDomainBadge color={domainPalette?.name} title={domain?.name} className="max-w-full">
            {domain?.name ?? t["growth.capability.summary"]}
          </GrowthDomainBadge>
          {display.stale && (
            <GlowBadge tone="warning" intensity={0.45}>
              {t["growth.staleShort"]}
            </GlowBadge>
          )}
        </>
      )}
      details={(
        <>
          <ol className="grid grid-cols-6 gap-1.5" aria-label={t["growth.level"]}>
            {LEVEL_GRADES.map((letter, index) => {
              const level = index + 1;
              const current = level === capability.level;
              const target = level === capability.targetLevel;
              return (
                <li key={letter} aria-current={current || undefined} className="flex flex-col items-center gap-2">
                  <span className="flex h-5 items-center">
                    <GrowthGradeMark
                      level={level}
                      variant={current ? "chip" : "text"}
                      className={current ? undefined : quietGrade}
                      title={current ? t["growth.board.current"] : target ? t["growth.target"] : undefined}
                    />
                  </span>
                  <span
                    aria-hidden
                    className="flex h-1 w-full items-center justify-center rounded-full bg-strong/50"
                    style={{ backgroundColor: level <= capability.level ? gradePalette.name : undefined }}
                  >
                    {target && (
                      <span
                        data-tooltip={t["growth.target"]}
                        className="size-2.5 rotate-45 border-2 border-[var(--c-card)] bg-primary"
                      />
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          <GrowthDetailFacts>
            <DetailFact label={t["growth.target"]}>
              {capability.targetLevel === null
                ? t["growth.targetNone"]
                : <GrowthGradeMark level={capability.targetLevel} className={quietGrade} size="md" showName />}
            </DetailFact>
            {gap !== null && (
              <DetailFact label={t["growth.gap"]}>{gap > 0 ? `+${gap}` : gap}</DetailFact>
            )}
            {capability.targetLevel !== null && capability.targetDate && (
              <DetailFact label={t["growth.targetDate"]}>
                <time style={seasonTitleStyle}>{capability.targetDate}</time>
              </DetailFact>
            )}
          </GrowthDetailFacts>
        </>
      )}
    >
        <span className="text-section font-semibold tabular-nums" style={{ ...seasonTitleStyle, color: gradePalette.name }}>
          {t["growth.rank.points"].replace("{points}", String(display.score))}
        </span>
    </GrowthDetailHeading>
  );

  const challengesList = (
    <RelatedCard
      title={t["growth.capability.challenges"]}
      count={relatedChallenges.length}
      palette={gradePalette}
      add={{ label: t["growth.addChallenge"], onClick: onNewChallenge }}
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
                <span className="flex w-8 shrink-0 self-center">
                  <GrowthGradeMark
                    level={challenge.difficultyLevel}
                    variant="chip"
                    title={t["growth.challengeDifficulty"]}
                  />
                </span>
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
    </RelatedCard>
  );

  const tasksList = (
    <RelatedCard
      title={t["growth.tasks.related"]}
      count={relatedCount ? `${relatedDone.length} / ${relatedCount}` : 0}
      palette={gradePalette}
      add={{ label: t["growth.tasks.new"], onClick: () => onNewTask({ capabilityId: capability.id }) }}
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
    </RelatedCard>
  );

  const timeline = (
    <section>
      <GrowthSectionHeading
        title={t["growth.timelineHeading"]}
        count={loading || failed ? undefined : events.length}
        add={{ label: t["growth.addEvidence"], onClick: onAddEvidence }}
      />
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
                    <GrowthTimelineLabel>{year}</GrowthTimelineLabel>
                  </div>
                )}
                <GrowthTimelineNode index={i} count={events.length} dotColor={gradePalette.name}>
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
            <CapabilityInsights key={capabilityId} palette={gradePalette} entries={capability.insights} editing={editing} onEdit={setEditing} onSave={saveInsights} />
            {challengesList}
            {tasksList}
            <RelatedArtifacts title={t["growth.artifacts"]} items={works} palette={gradePalette}
              onOpen={onOpenArtifact} onCreate={onNewArtifact} />
          </>
        )}
      >
        {failed && (
          <RetryNotice message={t["growth.historyFailed"]} onRetry={() => { setLoading(true); setAttempt((value) => value + 1); }} />
        )}
        <div className="space-y-6 [&_h2]:[font-family:var(--font-display)]">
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
