import FlipList from "../FlipList";
import { lazy, Suspense, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from "react";
import { Pencil } from "lucide-react";
import TideLoader from "../TideLoader";
import Button from "../Button";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import { gradeColor } from "../../lib/colors";
import { levelGrade } from "../../lib/growth";
import Badge from "../Badge";
import { seasonTitleStyle } from "../../lib/displayTitle";
import GrowthSectionHeading from "./GrowthSectionHeading";
import type { MarkdownEditorHandle } from "../MarkdownEditorField";
import { useT } from "../../i18n";
import { useTabGuard } from "../../lib/workspace/sessions";
import { useToast } from "../../lib/toast";
import GrowthDetailLayout, { GrowthDetailHeading, RelatedCard, GrowthDetailFacts, DetailFact, LinkedCapabilityFact } from "./GrowthDetailLayout";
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
  capabilityLevel?: number;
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
  capabilityLevel,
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
  const criteria = challenge.criteria.trim() && (
    <section>
      <GrowthSectionHeading title={t["growth.challengeCriteria"]} />
      <Paragraph>{challenge.criteria}</Paragraph>
    </section>
  );

  const gradePalette = gradeColor(levelGrade(challenge.difficultyLevel));
  const facts = (
    <GrowthDetailFacts>
      <LinkedCapabilityFact item={challenge} level={capabilityLevel} onOpen={onOpenCapability} />
      {challenge.seasonTitle && (
        <DetailFact label={t["growth.challengeSeason"]}>
          <span className="min-w-0">{challenge.seasonTitle}</span>
        </DetailFact>
      )}
      <DetailFact label={t["growth.challengeCreatedOn"]}>
        <time style={seasonTitleStyle}>{localDateFromStamp(challenge.createdAt)}</time>
      </DetailFact>
      {challenge.resolvedOn && (
        <DetailFact label={t["growth.challengeResolvedOn"]}>
          <time style={seasonTitleStyle}>{challenge.resolvedOn}</time>
        </DetailFact>
      )}
    </GrowthDetailFacts>
  );

  const heading = (
    <GrowthDetailHeading
      level={challenge.difficultyLevel}
      gradePalette={gradePalette}
      label={t["growth.challengeDifficulty"]}
      title={challenge.title}
      badge={(
        <Badge variant="outline" className="flex items-center gap-1">
          <ChallengeStatusIcon value={challenge.status} />
          {t[CHALLENGE_STATUS_KEYS[challenge.status]]}
        </Badge>
      )}
      details={facts}
    />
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
    <EmptyState size="card" text={t["growth.challengeProcessEmpty"]} />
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
    <EmptyState size="card" text={t["growth.challengeReflectionEmpty"]} />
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
    <RelatedCard
      title={t["growth.challenge.tasks"]}
      count={challengeTasks.length ? `${completed} / ${challengeTasks.length}` : 0}
      palette={gradePalette}
      add={{
        label: t["growth.challenge.addTask"],
        onClick: () => onNewTask({ capabilityId: challenge.capabilityId, challengeId: challenge.id }),
      }}
    >
      {challengeTasks.length === 0 ? (
        <EmptyState size="card" text={t["growth.challenge.noTasks"]} />
      ) : (
        <FlipList>
          {challengeTasks.map((task) => (
            <li key={task.id} data-flip-id={task.id} data-flip-exit="">
              <GrowthTaskRow
                task={task}
                showCompletedDate
                toggling={togglingIds.has(task.id)}
                onOpen={() => onOpenTask(task)}
                onToggle={() => void toggle(task)}
                onDelete={() => onDeleteTask(task)}
              />
            </li>
          ))}
        </FlipList>
      )}
    </RelatedCard>
  );

  return (
    <>
      <GrowthDetailLayout
        heading={heading}
        aside={(
          <>
            {taskSection}
            <RelatedArtifacts palette={gradePalette} title={t["growth.challengeArtifacts"]} items={linked} onOpen={onOpenArtifact} onCreate={onNewArtifact} />
          </>
        )}
      >
        <div className="space-y-6 [&_h2]:[font-family:var(--font-display)]">
          {challenge.description.trim() && (
            <section>
              <GrowthSectionHeading title={t["growth.challengeDescription"]} />
              <Suspense fallback={<TideLoader scene="dialog" className="py-2" label={t["growth.loading"]} />}>
                <GrowthMarkdown content={challenge.description} />
              </Suspense>
            </section>
          )}
          {criteria}
          {processSection}
          {reflectionSection}
        </div>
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
