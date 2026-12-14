import { lazy, Suspense, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { ArrowUpRight, Plus, Pencil } from "lucide-react";
import TideLoader from "../TideLoader";
import Button from "../Button";
import Badge from "../Badge";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import SectionCard from "../SectionCard";
import GrowthSectionHeading from "./GrowthSectionHeading";
import type { MarkdownEditorHandle } from "../MarkdownEditorField";
import { useT } from "../../i18n";
import { useTabGuard } from "../../lib/workspace/sessions";
import { useToast } from "../../lib/toast";
import GrowthGradeMark from "./GrowthGradeMark";
import GrowthDetailLayout, { GrowthDetailHeading } from "./GrowthDetailLayout";
import RelatedArtifacts from "./RelatedArtifacts";
import GrowthChallengeEditor from "./GrowthChallengeEditor";
import { localDateFromStamp } from "../../lib/dates";
import type {
  GrowthArtifact,
  GrowthChallenge,
  GrowthTask,
} from "../../shared/models";
import {
  CHALLENGE_STATUS_KEYS,
} from "./labels";
import type { GrowthTaskDefaults } from "./types";
import GrowthTaskRow from "./GrowthTaskRow";
import { ChallengeStatusIcon } from "./GrowthBadges";
import { useGrowthTaskActions } from "./useGrowthTaskActions";

const GrowthMarkdown = lazy(() => import("./GrowthMarkdown"));

export type ChallengeLeaveGuard = (leave: () => void) => void;

interface Props {
  guard?: Ref<ChallengeLeaveGuard>;
  challenge: GrowthChallenge;
  /** All works, filtered here to the ones this challenge produced. */
  artifacts: GrowthArtifact[];
  /** All tasks, filtered here to this challenge's steps. */
  tasks: GrowthTask[];
  onOpenArtifact: (artifact: GrowthArtifact) => void;
  onNewArtifact: () => void;
  onOpenTask: (task: GrowthTask) => void;
  onDeleteTask: (task: GrowthTask) => void;
  onNewTask: (defaults: GrowthTaskDefaults) => void;
  onTaskToggled: (task: GrowthTask, action: "completed" | "reopened") => void;
  onOpenCapability: (capabilityId: number) => void;
  /** Refresh the shared challenge after an inline edit. */
  onUpdated: (challenge: GrowthChallenge) => void;
  onChanged: () => void;
}

function Paragraph({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-[800px] whitespace-pre-wrap text-body leading-[1.85] text-secondary [overflow-wrap:anywhere]">{children}</p>
  );
}

export default function GrowthChallengeDetail({
  guard,
  challenge,
  artifacts,
  onOpenArtifact,
  onNewArtifact,
  tasks,
  onOpenTask,
  onDeleteTask,
  onNewTask,
  onTaskToggled,
  onOpenCapability,
  onUpdated,
  onChanged,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const { togglingIds, toggle } = useGrowthTaskActions(onChanged, onTaskToggled);
  const [processEditing, setProcessEditing] = useState(false);
  const [processDraft, setProcessDraft] = useState(challenge.body);
  const [processSaving, setProcessSaving] = useState(false);
  const [reflectionEditing, setReflectionEditing] = useState(false);
  const [reflectionDraft, setReflectionDraft] = useState(challenge.reflection);
  const [reflectionSaving, setReflectionSaving] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
  const processEditRef = useRef<HTMLButtonElement>(null);
  const processEditorRef = useRef<MarkdownEditorHandle>(null);
  const reflectionEditRef = useRef<HTMLButtonElement>(null);

  const revision = useRef(0);
  const [blockEdited, setBlockEdited] = useState(false);
  const originalBody = challenge.body.replace(/\r\n?/g, "\n");
  const processDirty = processEditing && (blockEdited || processDraft !== originalBody);
  const reflectionDirty = reflectionEditing && reflectionDraft !== challenge.reflection;

  const exitProcessEdit = () => {
    setBlockEdited(false);
    setProcessEditing(false);
    requestAnimationFrame(() => processEditRef.current?.focus());
  };
  const exitReflectionEdit = () => {
    setReflectionEditing(false);
    requestAnimationFrame(() => reflectionEditRef.current?.focus());
  };
  // Manual drafts stay mounted while parked. Reading a nested Markdown
  // editor commits its block, so only do that when preparing a close.
  const hasDraft = () => reflectionDirty || (processEditing
    && (processEditorRef.current?.read() ?? processDraft) !== originalBody);
  const saving = processSaving || reflectionSaving;
  const pending = saving || processDirty || reflectionDirty;
  useTabGuard(pending, {
    pending: () => pending,
    revision: () => revision.current,
    prepare: async () => {
      if (saving) return false;
      if (hasDraft()) return "confirm";
      setBlockEdited(false);
      return true;
    },
  });
  // The standalone development preview has no workspace provider.
  useImperativeHandle(guard, () => (leave) => {
    if (saving) return;
    if (hasDraft()) setPendingLeave(() => leave);
    else leave();
  });

  const saveProcess = async (body: string) => {
    if (processSaving) return;
    setProcessSaving(true);
    try {
      const updated = await window.desktop.updateGrowthChallenge(challenge.id, {
        body,
      });
      onUpdated(updated);
      exitProcessEdit();
    } catch {
      showToast(t["common.actionFailed"], "error");
    } finally {
      setProcessSaving(false);
    }
  };

  const saveReflection = async () => {
    if (reflectionSaving) return;
    setReflectionSaving(true);
    try {
      const updated = await window.desktop.updateGrowthChallenge(challenge.id, {
        reflection: reflectionDraft,
      });
      onUpdated(updated);
      exitReflectionEdit();
    } catch {
      showToast(t["common.actionFailed"], "error");
    } finally {
      setReflectionSaving(false);
    }
  };

  const linked = artifacts.filter((artifact) => artifact.challengeId === challenge.id);
  const challengeTasks = [
    ...tasks.filter(
      (task) => task.challenge?.id === challenge.id && task.completedAt === null,
    ),
    ...tasks.filter(
      (task) => task.challenge?.id === challenge.id && task.completedAt !== null,
    ),
  ];
  const isSettled = challenge.status !== "open";
  const heading = (
    <GrowthDetailHeading title={challenge.title} intro={challenge.description}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className="flex items-center gap-1">
          <ChallengeStatusIcon value={challenge.status} />
          {t[CHALLENGE_STATUS_KEYS[challenge.status]]}
        </Badge>
        <GrowthGradeMark
          level={challenge.difficultyLevel}
          variant="chip"
          title={t["growth.challengeDifficulty"]}
        />
      </div>
    </GrowthDetailHeading>
  );

  const criteria = challenge.criteria.trim() && (
    <div className="space-y-1 border-l-2 border-accent/50 pl-3">
      <span className="block text-caption font-medium text-secondary">
        {t["growth.challengeCriteria"]}
      </span>
      <Paragraph>{challenge.criteria}</Paragraph>
    </div>
  );

  const facts = (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
      {challenge.capabilityName && (
        <div className="min-w-0">
          <dt className="field-label">{t["growth.challengeCapability"]}</dt>
          <dd className="flex min-w-0 items-center gap-1">
            <span className="break-words text-control text-secondary">
              {challenge.capabilityName}
            </span>
            {challenge.capabilityId !== null && (
              <Button
                variant="ghost"
                size="icon-xs"
                title={t["growth.openCapability"]}
                aria-label={t["growth.openCapability"]}
                onClick={() => onOpenCapability(challenge.capabilityId!)}
              >
                <ArrowUpRight size={12} />
              </Button>
            )}
          </dd>
        </div>
      )}
      {challenge.seasonTitle && (
        <div className="min-w-0">
          <dt className="field-label">{t["growth.challengeSeason"]}</dt>
          <dd className="break-words text-control text-secondary">
            {challenge.seasonTitle}
          </dd>
        </div>
      )}
      <div className="min-w-0">
        <dt className="field-label">{t["growth.challengeCreatedOn"]}</dt>
        <dd className="text-control tabular-nums text-secondary">
          {localDateFromStamp(challenge.createdAt)}
        </dd>
      </div>
      {challenge.resolvedOn && (
        <div className="min-w-0">
          <dt className="field-label">{t["growth.challengeResolvedOn"]}</dt>
          <dd className="text-control tabular-nums text-secondary">
            {challenge.resolvedOn}
          </dd>
        </div>
      )}
    </dl>
  );

  const processEditAction = !processEditing ? (
    <Button
      ref={processEditRef}
      variant="ghost"
      size="icon-xs"
      disabled={reflectionEditing}
      title={
        reflectionEditing
          ? t["growth.cardEditorBusy"]
          : t["growth.challengeProcessEdit"]
      }
      aria-label={
        reflectionEditing
          ? t["growth.cardEditorBusy"]
          : t["growth.challengeProcessEdit"]
      }
      onClick={() => {
        setProcessDraft(originalBody);
        setProcessEditing(true);
      }}
    >
      <Pencil size={12} />
    </Button>
  ) : undefined;

  const processBody = challenge.body.trim() ? (
    <Suspense
      fallback={
        <TideLoader scene="dialog" className="py-2" label={t["growth.loading"]} />
      }
    >
      <GrowthMarkdown content={challenge.body} />
    </Suspense>
  ) : (
    <p className="text-caption text-faint">{t["growth.challengeProcessEmpty"]}</p>
  );

  const reflectionEditAction = !reflectionEditing ? (
    <Button
      ref={reflectionEditRef}
      variant="ghost"
      size="icon-xs"
      disabled={processEditing}
      title={
        processEditing
          ? t["growth.cardEditorBusy"]
          : t["growth.challengeReflectionEdit"]
      }
      aria-label={
        processEditing
          ? t["growth.cardEditorBusy"]
          : t["growth.challengeReflectionEdit"]
      }
      onClick={() => {
        setReflectionDraft(challenge.reflection);
        setReflectionEditing(true);
      }}
    >
      <Pencil size={12} />
    </Button>
  ) : undefined;

  const reflectionBody = challenge.reflection.trim() ? (
    <Paragraph>{challenge.reflection}</Paragraph>
  ) : (
    <p className="text-caption text-faint">{t["growth.challengeReflectionEmpty"]}</p>
  );

  const processSection = (
    <section>
      <GrowthSectionHeading title={t["growth.challengeProcess"]}>
        {processEditAction}
      </GrowthSectionHeading>
      {processEditing ? (
        <GrowthChallengeEditor
          value={processDraft}
          placeholder={t["growth.challengeProcessPlaceholder"]}
          dirty={processDirty}
          saving={processSaving}
          minHeightClassName="min-h-[240px]"
          markdown={{ editorRef: processEditorRef, onDraftInput: () => {
            revision.current++;
            setBlockEdited(true);
          } }}
          onChange={(text) => {
            revision.current++;
            setBlockEdited(false);
            setProcessDraft(text);
          }}
          onSave={(body) => void saveProcess(body)}
          onCancel={exitProcessEdit}
        />
      ) : (
        processBody
      )}
    </section>
  );

  const reflectionSection = isSettled ? (
    <section>
      <GrowthSectionHeading title={t["growth.challengeReflection"]}>
        {reflectionEditAction}
      </GrowthSectionHeading>
      {reflectionEditing ? (
        <GrowthChallengeEditor
          value={reflectionDraft}
          placeholder={t["growth.challengeReflectionPlaceholder"]}
          dirty={reflectionDirty}
          saving={reflectionSaving}
          minHeightClassName="min-h-[180px]"
          onChange={(text) => { revision.current++; setReflectionDraft(text); }}
          onSave={() => void saveReflection()}
          onCancel={exitReflectionEdit}
        />
      ) : (
        reflectionBody
      )}
    </section>
  ) : null;

  const completed = challengeTasks.filter((task) => task.completedAt !== null).length;
  const taskSection = (
    <SectionCard
      title={t["growth.challenge.tasks"]}
      count={challengeTasks.length ? `${completed} / ${challengeTasks.length}` : 0}
      headerActions={
        <Button
          variant="ghost"
          size="icon-xs"
          title={t["growth.challenge.addTask"]}
          aria-label={t["growth.challenge.addTask"]}
          onClick={() =>
            onNewTask({ capabilityId: challenge.capabilityId, challengeId: challenge.id })
          }
        >
          <Plus size={14} />
        </Button>
      }
      bodyClassName="p-2"
    >
      {challengeTasks.length === 0 ? (
        <EmptyState size="card" text={t["growth.challenge.noTasks"]} />
      ) : (
        <div>
          {challengeTasks.map((task) => (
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

  return (
    <>
      <GrowthDetailLayout
        heading={heading}
        aside={(
          <>
            {facts}
            {taskSection}
            <RelatedArtifacts title={t["growth.challengeArtifacts"]} items={linked} onOpen={onOpenArtifact} onCreate={onNewArtifact} />
          </>
        )}
      >
        {criteria}
        {processSection}
        {reflectionSection}
      </GrowthDetailLayout>
      <ConfirmDialog
        open={pendingLeave !== null}
        title={t["growth.cardEditorDiscardTitle"]}
        message={t["growth.cardEditorDiscardMessage"]}
        confirmLabel={t["growth.cardEditorDiscardConfirm"]}
        variant="default"
        onConfirm={() => { setPendingLeave(null); pendingLeave?.(); }}
        onClose={() => setPendingLeave(null)}
      />
    </>
  );
}
