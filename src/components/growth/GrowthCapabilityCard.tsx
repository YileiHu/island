import { useEffect, useState, type CSSProperties } from "react";
import { Plus, Trash2, Pencil, Gauge } from "lucide-react";
import Modal from "../Modal";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import Badge from "../Badge";
import GlowBadge from "../GlowBadge";
import ItemRow from "../ItemRow";
import EmptyState from "../EmptyState";
import SectionCard from "../SectionCard";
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
  LEVEL_NAME_KEYS,
} from "./labels";
import GrowthLevelBar from "./GrowthLevelBar";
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
  const [bodyRef, { width }] = useElementSize<HTMLDivElement>();
  // Wide: both panes stay put and each list scrolls inside its own well.
  // Narrow: the document body scrolls normally.
  const twoColumn = width >= 900;
  const gridLists = twoColumn && width >= 1000;

  const capabilityId = capability?.id ?? null;

  // Switching capability must not show the previous one's rows while the new
  // ones load.
  useEffect(() => {
    setEvidence([]);
    setSnapshots([]);
    if (capabilityId !== null) setLoading(true);
  }, [capabilityId]);

  useEffect(() => {
    if (!open || capabilityId === null) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      window.desktop.listGrowthEvidence(capabilityId),
      window.desktop.listGrowthSnapshots(capabilityId),
    ])
      .then(([rows, history]) => {
        if (cancelled) return;
        setEvidence(rows);
        setSnapshots(history);
      })
      .catch(() => { /* keep the previous lists */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, capabilityId, capability?.level, capability?.evidenceCount]);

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
  const targetLabel = capability
    ? capability.targetLevel === null
      ? t["growth.targetNone"]
      : (
        <span className="inline-flex flex-wrap items-baseline gap-1">
          <GrowthGradeMark level={capability.targetLevel} size="sm" showName />
          {capability.targetDate && <span>· {capability.targetDate}</span>}
        </span>
      )
    : "";
  const gapLabel = gap === null ? "—" : gap > 0 ? `+${gap}` : String(gap);
  const lastEvidenceLabel = capability?.lastEvidenceAt
    ? localDateFromStamp(capability.lastEvidenceAt)
    : "—";
  const countsLabel = t["growth.capability.counts"]
    .replace("{challenges}", String(relatedChallenges.length))
    .replace("{tasks}", String(relatedCount));

  if (!capability || !display) return null;

  const listClass = twoColumn
    ? gridLists
      ? ""
      : "flex-1"
    : "max-h-[300px] flex-shrink-0";

  const snapshotRows = (
    <>
      {loading && snapshots.length === 0 ? (
        <SkeletonRows count={3} />
      ) : snapshots.length === 0 ? (
        <EmptyState size="card" text={t["growth.emptySnapshots"]} />
      ) : (
        <div>
          {snapshots.map((row) => (
            <ItemRow
              key={row.id}
              leading={
                <span className="w-24 flex-shrink-0 text-caption tabular-nums text-faint">
                  {formatStamp(row.takenAt)}
                </span>
              }
              title={
                <span className="flex min-w-0 max-w-full items-baseline gap-1.5">
                  <GrowthGradeMark level={row.level} size="sm" className="flex-shrink-0" />
                  <span className="min-w-0 flex-1 truncate">
                    {row.note || t[LEVEL_NAME_KEYS[row.level - 1]]}
                  </span>
                </span>
              }
              meta={
                <span className="flex flex-shrink-0 items-center gap-1.5">
                  <GrowthLevelBar level={row.level} />
                </span>
              }
            />
          ))}
        </div>
      )}
    </>
  );

  const definitionFillsCell = gridLists || twoColumn;
  const definitionCard = (
    <SectionCard
      title={t["growth.capability.definitionNotes"]}
      className={`flex min-h-0 flex-col ${
        gridLists ? "" : twoColumn ? "flex-1" : "flex-shrink-0"
      }`}
      bodyClassName={
        definitionFillsCell
          ? "min-h-0 flex-1 overflow-y-auto p-3 space-y-2"
          : "max-h-[140px] overflow-y-auto p-3 space-y-2"
      }
    >
      {capability.evidenceDefinition && (
        <div>
          <span className="field-label">{t["growth.evidenceDefinition"]}</span>
          <p className="whitespace-pre-wrap text-body leading-relaxed text-secondary">
            {capability.evidenceDefinition}
          </p>
        </div>
      )}
      {capability.notes && (
        <div>
          <span className="field-label">{t["growth.notes"]}</span>
          <p className="whitespace-pre-wrap text-body leading-relaxed text-secondary">
            {capability.notes}
          </p>
        </div>
      )}
      {!capability.evidenceDefinition && !capability.notes && (
        <EmptyState size="card" text={t["growth.capability.definitionEmpty"]} />
      )}
    </SectionCard>
  );

  const domainPalette = domain ? tagColor(domain.theme as TagColorKey) : undefined;
  const grade = levelGrade(capability.level);
  const gradePalette = gradeColor(grade);
  const sovereignBorder = grade === "SSS";
  const summaryStyle: CSSProperties = sovereignBorder
    ? {
        backgroundColor: SSS_FILL,
        backgroundImage: `linear-gradient(${SSS_FILL}, ${SSS_FILL}), ${SSS_RAINBOW_CONIC}`,
        backgroundClip: "padding-box, border-box",
        backgroundOrigin: "border-box",
        borderColor: "transparent",
        borderWidth: 2,
        borderStyle: "solid",
      }
    : { borderColor: gradePalette.name, borderWidth: 2 };
  // The capability name carries the grade colour; SSS glows white because its
  // summary card forces dark mode, so `gradePalette.name` resolves to the light
  // tone there.
  const nameGlowColor = sovereignBorder ? gradePalette.name : gradePalette.bar;
  const summaryCard = (
    <SectionCard
      title={domain?.name ?? t["growth.capability.summary"]}
      showHeader={false}
      tintColor={gradePalette}
      tintScope="full"
      className={`flex-shrink-0${sovereignBorder ? " sss-card" : ""}`}
      bodyClassName="px-3 pb-3 pt-2 space-y-3"
      style={summaryStyle}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <GrowthGradeMark level={capability.level} variant="hero" />
            {/* The name group is centred against the 64px letter; inside it the
                dash / name / score keep one baseline. */}
            <div className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-3 gap-y-1">
              <GrowthDisplayTitle
                as="span"
                ariaHidden
                tier="l"
                glowColor={nameGlowColor}
                className="select-none text-faint"
              >
                -
              </GrowthDisplayTitle>
              <GrowthDisplayTitle
                tier="l"
                glowColor={nameGlowColor}
                className="min-w-0 max-w-full break-words"
                style={{ color: gradePalette.name }}
                title={capability.name}
              >
                {capability.name}
              </GrowthDisplayTitle>
              <span className="text-caption tabular-nums text-muted">{display.score}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <GrowthDomainBadge color={domainPalette?.name} className="text-caption">
              {domain?.name ?? t["growth.capability.summary"]}
            </GrowthDomainBadge>
            <span className="text-caption text-muted">{countsLabel}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {capability.status !== "active" && <StatusBadge value={capability.status} />}
          {display.stale && capability.status !== "archived" && (
            <GlowBadge tone="warning" intensity={0.45} borderWidth={1.5}>
              {t["growth.staleShort"]}
            </GlowBadge>
          )}
          <HalfLifeBadge value={capability.halfLife} />
          <PortabilityBadge value={capability.portability} />
        </div>
      </div>

      {capability.status === "archived" && (
        <p className="text-caption text-faint">{t["growth.archivedHint"]}</p>
      )}

      <GrowthLevelBar
        size="lg"
        level={capability.level}
        targetLevel={capability.targetLevel}
        showScale
        track
      />

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <div className="min-w-0">
          <span className="field-label">{t["growth.target"]}</span>
          <span className="block text-caption text-secondary">{targetLabel}</span>
        </div>
        <div className="min-w-0">
          <span className="field-label">{t["growth.gap"]}</span>
          <span className="block text-caption tabular-nums text-secondary">{gapLabel}</span>
        </div>
        <div className="min-w-0">
          <span className="field-label">{t["growth.evidence"]}</span>
          <span className="block text-caption tabular-nums text-secondary">
            {capability.evidenceCount}
          </span>
        </div>
        <div className="min-w-0">
          <span className="field-label">{t["growth.lastEvidence"]}</span>
          <span className="block text-caption tabular-nums text-secondary">
            {lastEvidenceLabel}
          </span>
        </div>
      </div>
    </SectionCard>
  );

  const challengesList = (
    <SectionCard
      title={t["growth.capability.challenges"]}
      count={relatedChallenges.length}
      tintColor={tagColor("violet")}
      className={`flex min-h-0 flex-col ${listClass}`}
      bodyClassName="min-h-0 flex-1 overflow-y-auto p-2"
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
              title={
                <span
                  className={`truncate ${
                    challenge.status === "open" ? "text-primary" : "text-secondary"
                  }`}
                >
                  {challenge.title}
                </span>
              }
              meta={
                <span className="flex-shrink-0 text-caption text-faint">
                  {t[CHALLENGE_STATUS_KEYS[challenge.status]]}
                  {challenge.resolvedOn ? ` · ${challenge.resolvedOn}` : ""}
                </span>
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
      tintColor={tagColor("green")}
      className={`flex min-h-0 flex-col ${listClass}`}
      bodyClassName="min-h-0 flex-1 overflow-y-auto p-2"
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
      count={evidence.length}
      tintColor={tagColor("gold")}
      className={`flex min-h-0 flex-col ${listClass}`}
      bodyClassName="min-h-0 flex-1 overflow-y-auto p-2"
      headerActions={
        <Button
          variant="ghost"
          size="icon-xs"
          title={t["growth.addEvidence"]}
          aria-label={t["growth.addEvidence"]}
          onClick={onAddEvidence}
        >
          <Plus size={14} />
        </Button>
      }
    >
      {loading && evidence.length === 0 ? (
        <SkeletonRows count={3} />
      ) : evidence.length === 0 ? (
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
                    <span className="mt-0.5 block text-caption text-faint">{row.detail}</span>
                  )}
                </>
              }
              meta={
                <span className="flex-shrink-0 text-caption tabular-nums text-faint">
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
        className={`w-full ${twoColumn ? "flex h-full min-h-0 flex-col" : ""}`}
      >
        <div
          className={
            twoColumn
              ? "grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] grid-cols-[minmax(0,1fr)_380px] gap-6"
              : "flex flex-col gap-5"
          }
        >
          <div
            className={
              twoColumn ? "flex min-h-0 flex-col gap-3" : "flex flex-col gap-4"
            }
          >
            {summaryCard}

            <div
              className={
                twoColumn
                  ? gridLists
                    ? "grid min-h-0 flex-1 grid-cols-2 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3"
                    : "flex min-h-0 flex-1 flex-col gap-3"
                  : "flex flex-col gap-3"
              }
            >
              {definitionCard}
              {evidenceList}
              {challengesList}
              {tasksList}
            </div>
          </div>

          <aside
            className={`flex min-h-0 flex-col rounded-card border border-strong/40 bg-surface p-2 ${
              twoColumn ? "h-full" : "h-[300px] flex-shrink-0"
            }`}
          >
            <header className="flex flex-shrink-0 items-center gap-2 px-1 pb-2">
              <span className="text-caption text-muted">{t["growth.snapshotHistory"]}</span>
              <span className="text-caption tabular-nums text-faint">{snapshots.length}</span>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto">{snapshotRows}</div>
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
