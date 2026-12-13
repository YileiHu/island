import { useGrowthMilestone } from "../../lib/useGrowthMilestone";
import { useEffect, useState, type CSSProperties } from "react";
import { Plus, Trash2, Pencil, Gauge } from "lucide-react";
import Modal from "../Modal";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import Badge from "../Badge";
import GlowBadge from "../GlowBadge";
import ItemRow from "../ItemRow";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
import SectionCard from "../SectionCard";
import GrowthSectionHeading from "./GrowthSectionHeading";
import { SkeletonRows } from "../Skeleton";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import type {
  GrowthCapability,
  GrowthChallenge,
  GrowthDomain,
  GrowthEvidence,
  GrowthSnapshot,
  GrowthTask,
  GrowthTasksPayload,
} from "../../shared/models";
import { capabilityDisplay, capabilityGap, levelGrade } from "../../lib/growth";
import GrowthGradeMark from "./GrowthGradeMark";
import GrowthDisplayTitle from "./GrowthDisplayTitle";
import GrowthDomainBadge from "./GrowthDomainBadge";
import { DETAIL_TWO_COLUMN_WIDTH } from "./layout";
import {
  SSS_FILL,
  SSS_RAINBOW_CONIC,
  gradeColor,
  tagColor,
  type TagColorKey,
} from "../../lib/colors";
import { localDateFromStamp, localDateTimeFromStamp } from "../../lib/dates";
import {
  CHALLENGE_STATUS_KEYS,
  EVIDENCE_KIND_KEYS,
} from "./labels";
import GrowthLevelBar from "./GrowthLevelBar";
import GrowthInfoCard from "./GrowthInfoCard";
import GrowthTaskRow from "./GrowthTaskRow";
import { useGrowthTaskActions } from "./useGrowthTaskActions";
import type { GrowthTaskDefaults } from "./types";
import {
  HalfLifeBadge,
  PortabilityBadge,
  StatusBadge,
} from "./GrowthBadges";

interface Props {
  open: boolean;
  capability: GrowthCapability | null;
  domain: GrowthDomain | null;
  onClose: () => void;
  onEdit: () => void;
  onReview: () => void;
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

export default function GrowthCapabilityCard({
  open,
  capability,
  domain,
  onClose,
  onEdit,
  onReview,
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
  const showToast = useToast();
  const { togglingIds, toggle } = useGrowthTaskActions(onChanged, onTaskToggled);
  const [evidence, setEvidence] = useState<GrowthEvidence[]>([]);
  const [snapshots, setSnapshots] = useState<GrowthSnapshot[]>([]);
  const [deletingEvidence, setDeletingEvidence] = useState<GrowthEvidence | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [bodyRef, { width }] = useElementSize<HTMLDivElement>();
  // Wide: both panes stay put and each list scrolls inside its own well.
  // Narrow: the document body scrolls normally.
  const twoColumn = width >= DETAIL_TWO_COLUMN_WIDTH;
  // The goal and the two related lists still fit side by side after the sidebar stacks.
  const paired = width >= 680;

  const capabilityId = capability?.id ?? null;
  const gradeRef = useGrowthMilestone(open ? capability?.id : undefined, capability?.level ?? 0);

  // Switching capability must not show the previous one's rows while the new
  // ones load.
  useEffect(() => {
    setFailed(false);
    setEvidence([]);
    setSnapshots([]);
    if (capabilityId !== null) setLoading(true);
  }, [capabilityId]);

  useEffect(() => {
    if (!open || capabilityId === null) return;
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
  }, [open, capabilityId, capability?.level, capability?.evidenceCount, attempt]);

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

  const display = capability ? capabilityDisplay(capability) : null;
  const gap = capability ? capabilityGap(capability) : null;
  const relatedOpenAll = capability
    ? tasks.open.filter((task) => task.capability?.id === capability.id)
    : [];
  const relatedDoneAll = capability
    ? tasks.completed.filter((task) => task.capability?.id === capability.id)
    : [];
  const relatedOpen = relatedOpenAll.slice(0, 10);
  const relatedDone = relatedDoneAll.slice(0, 10);
  const relatedCount = relatedOpenAll.length + relatedDoneAll.length;
  const relatedChallenges = capability
    ? challenges.filter((challenge) => challenge.capabilityId === capability.id)
    : [];
  const openChallenges = relatedChallenges.filter((challenge) => challenge.status === "open");
  const resolvedChallenges = relatedChallenges
    .filter((challenge) => challenge.status !== "open")
    .sort((a, b) => (b.resolvedOn ?? "").localeCompare(a.resolvedOn ?? ""))
    .slice(0, 3);
  const visibleChallenges = [...openChallenges.slice(0, 3), ...resolvedChallenges];
  const countsLabel = t["growth.capability.counts"]
    .replace("{challenges}", String(relatedChallenges.length))
    .replace("{tasks}", String(relatedCount));

  if (!capability || !display) return null;

  const listBody = (empty: boolean) =>
    twoColumn
      ? `min-h-0 flex-1 overflow-y-auto px-2 pb-2${empty ? " grid place-items-center" : ""}`
      : "px-2 pb-2";

  const snapshotRows = (
    <>
      {loading && snapshots.length === 0 ? (
        <SkeletonRows count={3} />
      ) : snapshots.length === 0 ? failed ? null : (
        <EmptyState size="card" text={t["growth.emptySnapshots"]} />
      ) : (
        <div>
          {snapshots.map((row, index) => {
            const month = localDateFromStamp(row.takenAt).slice(0, 7);
            const startsMonth = !index || !localDateFromStamp(snapshots[index - 1].takenAt).startsWith(month);
            return (
              <div key={row.id}>
                {startsMonth && (
                  <h4 className="px-2 pb-1 pt-3 text-caption font-medium tabular-nums text-secondary">{month}</h4>
                )}
                <ItemRow
                  multiline
                  title={
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <GrowthGradeMark level={row.level} size="md" showName />
                        <time className="text-caption tabular-nums text-tertiary">
                          {formatStamp(row.takenAt)}
                        </time>
                      </span>
                      {row.note && <span className="leading-relaxed text-secondary">{row.note}</span>}
                    </span>
                  }
                />
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  const definitionSection = !!(capability.evidenceDefinition || capability.notes) && (
    <section className="flex min-h-0 min-w-0 flex-col">
      <GrowthSectionHeading title={t["growth.capability.definitionNotes"]} />
      <div className={`space-y-3 ${twoColumn ? "min-h-0 overflow-y-auto pr-1" : ""}`}>
        {capability.evidenceDefinition && (
          <div>
            <span className="field-label">{t["growth.evidenceDefinition"]}</span>
            <p className="whitespace-pre-wrap break-words text-body leading-relaxed text-secondary">
              {capability.evidenceDefinition}
            </p>
          </div>
        )}
        {capability.notes && (
          <div>
            <span className="field-label">{t["growth.notes"]}</span>
            <p className="whitespace-pre-wrap break-words text-body leading-relaxed text-secondary">
              {capability.notes}
            </p>
          </div>
        )}
      </div>
    </section>
  );

  const grade = levelGrade(capability.level);
  const gradePalette = gradeColor(grade);
  const domainPalette = domain ? tagColor(domain.theme as TagColorKey) : undefined;
  const sovereignBorder = grade === "SSS";
  const summaryStyle: CSSProperties | undefined = sovereignBorder
    ? {
        backgroundColor: SSS_FILL,
        backgroundImage: `linear-gradient(${SSS_FILL}, ${SSS_FILL}), ${SSS_RAINBOW_CONIC}`,
        backgroundClip: "padding-box, border-box",
        backgroundOrigin: "border-box",
        borderColor: "transparent",
        borderWidth: 2,
        borderStyle: "solid",
      }
    : undefined;

  const summaryHeader = (
    <div className="flex min-w-0 items-center gap-5">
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
          {capability.status !== "active" && <StatusBadge value={capability.status} />}
          {display.stale && capability.status !== "archived" && (
            <GlowBadge tone="warning" intensity={0.45} borderWidth={1.5}>
              {t["growth.staleShort"]}
            </GlowBadge>
          )}
          <HalfLifeBadge value={capability.halfLife} />
          <PortabilityBadge value={capability.portability} />
        </div>
        {capability.status === "archived" && (
          <p className="text-caption text-tertiary">{t["growth.archivedHint"]}</p>
        )}
      </div>
    </div>
  );

  const summaryCard = (
    <GrowthInfoCard
      palette={gradePalette}
      className={`shrink-0${sovereignBorder ? " sss-card" : ""}`}
      style={summaryStyle}
      bodyClassName={`grid items-center gap-x-8 gap-y-4 px-6 py-5 ${paired ? "grid-cols-[minmax(0,1fr)_15rem]" : "grid-cols-1"}`}
      halo={!sovereignBorder}
      titleSlot={summaryHeader}
    >
      <div className="w-60 max-w-full space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-control text-tertiary">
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
        <GrowthLevelBar size="lg" level={capability.level} targetLevel={capability.targetLevel} showScale track />
        {capability.targetLevel !== null && capability.targetDate && (
          <div className="flex items-baseline justify-between gap-2 text-caption text-tertiary">
            {t["growth.targetDate"]}
            <time className="tabular-nums text-secondary">{capability.targetDate}</time>
          </div>
        )}
      </div>
    </GrowthInfoCard>
  );

  const challengesList = (
    <SectionCard
      title={t["growth.capability.challenges"]}
      count={relatedChallenges.length}
      className="flex min-h-0 min-w-0 flex-col"
      bodyClassName={listBody(visibleChallenges.length === 0)}
    >
      {visibleChallenges.length === 0 ? (
        <EmptyState size="card" text={t["growth.capability.noChallenges"]} />
      ) : (
        <div>
          {visibleChallenges.map((challenge) => (
            <ItemRow
              key={challenge.id}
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
                  <span className={`line-clamp-2 ${challenge.status === "open" ? "text-primary" : "text-secondary"}`}>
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
      count={relatedCount}
      className="flex min-h-0 min-w-0 flex-col"
      bodyClassName={listBody(relatedCount === 0)}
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

  const evidenceList = (
    <SectionCard
      title={t["growth.evidence"]}
      count={loading ? capability.evidenceCount : evidence.length}
      className="flex min-h-0 min-w-0 flex-col"
      bodyClassName={listBody(!loading && evidence.length === 0)}
      headerActions={
        <>
          {capability.lastEvidenceAt && (
            <span className="mr-2 truncate text-caption tabular-nums text-tertiary">
              {t["growth.lastEvidence"]} · {localDateFromStamp(capability.lastEvidenceAt)}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            title={t["growth.addEvidence"]}
            aria-label={t["growth.addEvidence"]}
            onClick={onAddEvidence}
          >
            <Plus size={14} />
          </Button>
        </>
      }
    >
      {loading && evidence.length === 0 ? (
        <SkeletonRows count={3} />
      ) : evidence.length === 0 ? failed ? null : (
        <EmptyState size="card" text={t["growth.emptyEvidence"]} />
      ) : (
        <div>
          {evidence.map((row) => (
            <ItemRow
              key={row.id}
              multiline
              leading={
                <Badge variant="neutral" className="flex-shrink-0">
                  {t[EVIDENCE_KIND_KEYS[row.kind]]}
                </Badge>
              }
              title={
                <>
                  <span className="block">{row.title}</span>
                  {row.detail && (
                    <span className="mt-0.5 block text-caption text-tertiary">{row.detail}</span>
                  )}
                </>
              }
              meta={
                <span className="flex-shrink-0 text-caption tabular-nums text-tertiary">
                  {row.happenedOn ?? localDateFromStamp(row.createdAt)}
                </span>
              }
              menuItems={[
                {
                  label: t["menu.delete"],
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onClick: () => setDeletingEvidence(row),
                },
              ]}
            />
          ))}
        </div>
      )}
    </SectionCard>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t["growth.capabilityDetailTitle"]}
      layout="document"
      position="center"
      headerActions={
        <>
          <Button
            variant="ghost"
            size="icon-sm"
            title={t["growth.edit"]}
            aria-label={t["growth.edit"]}
            onClick={onEdit}
          >
            <Pencil size={15} />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title={t["growth.review"]}
            aria-label={t["growth.review"]}
            onClick={onReview}
          >
            <Gauge size={15} />
          </Button>
        </>
      }
    >
      <div
        ref={bodyRef}
        className={`w-full ${twoColumn ? "flex h-full flex-col gap-5" : "space-y-6"}`}
      >
        {failed && (
          <RetryNotice message={t["growth.historyFailed"]} onRetry={() => { setLoading(true); setAttempt((value) => value + 1); }} />
        )}
        {summaryCard}
        {!twoColumn && definitionSection}
        <div
          className={
            twoColumn
              ? "grid min-h-[320px] flex-1 grid-cols-[minmax(0,1fr)_clamp(280px,30%,380px)] grid-rows-[minmax(0,1fr)] gap-6"
              : "space-y-6"
          }
        >
          <div className={twoColumn ? "grid min-h-0 min-w-0 grid-rows-2 gap-4" : "space-y-4"}>
            {evidenceList}
            <div
              role="group"
              aria-label={countsLabel}
              className={paired ? "grid min-h-0 min-w-0 grid-cols-2 gap-4" : "space-y-4"}
            >
              {challengesList}
              {tasksList}
            </div>
          </div>
          <aside className="flex min-h-0 min-w-0 flex-col gap-6">
            {twoColumn && definitionSection}
            <section className={twoColumn ? "flex min-h-[50%] flex-1 flex-col" : ""}>
              <GrowthSectionHeading title={t["growth.snapshotHistory"]} count={snapshots.length} />
              <div className={twoColumn ? "min-h-0 flex-1 overflow-y-auto" : ""}>{snapshotRows}</div>
            </section>
          </aside>
        </div>
      </div>

      <ConfirmDialog
        open={deletingEvidence !== null}
        message={t["growth.deleteEvidenceConfirm"]}
        onConfirm={confirmRemoveEvidence}
        onClose={() => setDeletingEvidence(null)}
      />
    </Modal>
  );
}
