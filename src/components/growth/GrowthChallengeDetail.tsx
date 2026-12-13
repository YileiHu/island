import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Flag, Loader2, Plus, Pencil } from "lucide-react";
import Modal from "../Modal";
import Button from "../Button";
import Badge from "../Badge";
import ConfirmDialog from "../ConfirmDialog";
import ItemRow from "../ItemRow";
import EmptyState from "../EmptyState";
import SectionCard from "../SectionCard";
import GrowthSectionHeading from "./GrowthSectionHeading";
import type { MarkdownEditorHandle } from "../MarkdownEditorField";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { growthCoverUrl, levelGrade } from "../../lib/growth";
import GrowthGradeMark from "./GrowthGradeMark";
import GrowthInfoCard from "./GrowthInfoCard";
import GrowthCardEditor from "./GrowthCardEditor";
import { DETAIL_TWO_COLUMN_WIDTH } from "./layout";
import { gradeColor, tagColor } from "../../lib/colors";
import { localDateFromStamp } from "../../lib/dates";
import type {
  GrowthArtifact,
  GrowthChallenge,
  GrowthTask,
} from "../../shared/models";
import {
  ARTIFACT_KIND_KEYS,
  CHALLENGE_STATUS_KEYS,
} from "./labels";
import type { GrowthTaskDefaults } from "./types";
import GrowthTaskRow from "./GrowthTaskRow";
import { ChallengeStatusIcon } from "./GrowthBadges";
import { useGrowthTaskActions } from "./useGrowthTaskActions";

const GrowthMarkdown = lazy(() => import("./GrowthMarkdown"));

interface Props {
  open: boolean;
  challenge: GrowthChallenge | null;
  /** All works, filtered here to the ones this challenge produced. */
  artifacts: GrowthArtifact[];
  /** All tasks, filtered here to this challenge's steps. */
  tasks: GrowthTask[];
  onClose: () => void;
  onEdit: (challenge: GrowthChallenge) => void;
  onResolve: (challenge: GrowthChallenge) => void;
  onOpenArtifact: (artifact: GrowthArtifact) => void;
  onOpenTask: (task: GrowthTask) => void;
  onDeleteTask: (task: GrowthTask) => void;
  onNewTask: (defaults: GrowthTaskDefaults) => void;
  onTaskToggled: (task: GrowthTask, action: "completed" | "reopened") => void;
  onOpenCapability: (capabilityId: number) => void;
  /** Keep the board's open detail in sync after inline process/reflection edits. */
  onUpdated: (challenge: GrowthChallenge) => void;
  onChanged: () => void;
}

function Paragraph({ children }: { children: ReactNode }) {
  return (
    <p className="max-w-[800px] whitespace-pre-wrap text-body leading-[1.85] text-secondary [overflow-wrap:anywhere]">{children}</p>
  );
}

export default function GrowthChallengeDetail({
  open,
  challenge,
  artifacts,
  onClose,
  onEdit,
  onResolve,
  onOpenArtifact,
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
  const [bodyRef, { width }] = useElementSize<HTMLDivElement>();
  const twoColumn = width >= DETAIL_TWO_COLUMN_WIDTH;
  const [processEditing, setProcessEditing] = useState(false);
  const [processDraft, setProcessDraft] = useState("");
  const [processSaving, setProcessSaving] = useState(false);
  const [reflectionEditing, setReflectionEditing] = useState(false);
  const [reflectionDraft, setReflectionDraft] = useState("");
  const [reflectionSaving, setReflectionSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const processEditRef = useRef<HTMLButtonElement>(null);
  const processEditorRef = useRef<MarkdownEditorHandle>(null);
  const reflectionEditRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setProcessEditing(false);
    setReflectionEditing(false);
    setDiscardOpen(false);
  }, [challenge?.id]);

  useEffect(() => {
    if (!processEditing) setProcessDraft(challenge?.body ?? "");
  }, [challenge?.id, challenge?.body, processEditing]);

  useEffect(() => {
    if (!reflectionEditing) setReflectionDraft(challenge?.reflection ?? "");
  }, [challenge?.id, challenge?.reflection, reflectionEditing]);

  if (!challenge) return null;

  // The summary card takes the difficulty grade's colour, the same way the
  // capability detail takes its level's: the challenge's own rank, not its season.
  const gradePalette = gradeColor(levelGrade(challenge.difficultyLevel));

  const processDirty = processEditing && processDraft !== challenge.body;
  const reflectionDirty = reflectionEditing && reflectionDraft !== challenge.reflection;

  const exitProcessEdit = () => {
    setProcessEditing(false);
    requestAnimationFrame(() => processEditRef.current?.focus());
  };
  const exitReflectionEdit = () => {
    setReflectionEditing(false);
    requestAnimationFrame(() => reflectionEditRef.current?.focus());
  };
  const requestClose = () => {
    // A save in flight will refresh the open detail through onUpdated; don't
    // let the user close underneath it and have the detail pop back open.
    if (processSaving || reflectionSaving) return;
    const processChanged = processEditing
      && (processEditorRef.current?.read() ?? processDraft) !== challenge.body.replace(/\r\n?/g, "\n");
    if (processChanged || reflectionDirty) {
      setDiscardOpen(true);
      return;
    }
    onClose();
  };
  const discardAndClose = () => {
    setDiscardOpen(false);
    setProcessEditing(false);
    setReflectionEditing(false);
    onClose();
  };

  const saveProcess = async (body: string) => {
    if (processSaving) return;
    setProcessSaving(true);
    try {
      const updated = await window.desktop.updateGrowthChallenge(challenge.id, {
        body,
      });
      onUpdated(updated);
      onChanged();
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
      onChanged();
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
  const readingSection = twoColumn ? "flex min-h-0 flex-1 flex-col" : "";
  const readingBody = twoColumn ? "min-h-0 flex-1 overflow-y-auto pr-1" : "";

  const summaryCard = (
    <GrowthInfoCard
      palette={gradePalette}
      title={challenge.title}
      className="flex-shrink-0"
      intro={challenge.description}
      badges={(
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
      )}
    >
      {challenge.criteria.trim() && (
        <div className="space-y-1 border-l-2 border-accent/50 pl-3">
          <span className="block text-caption font-medium text-secondary">
            {t["growth.challengeCriteria"]}
          </span>
          <Paragraph>{challenge.criteria}</Paragraph>
        </div>
      )}

      <dl className={`grid gap-x-6 gap-y-3 ${width >= 1060 ? "grid-cols-4" : "grid-cols-2"}`}>
        {challenge.capabilityName && (
          <div className="min-w-0">
            <dt className="field-label">{t["growth.challengeCapability"]}</dt>
            <dd className="flex min-w-0 items-center gap-1">
              <span className="truncate text-control text-secondary">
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
            <dd className="truncate text-control text-secondary">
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
    </GrowthInfoCard>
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
        setProcessDraft(challenge.body);
        setProcessEditing(true);
      }}
    >
      <Pencil size={12} />
    </Button>
  ) : undefined;

  const processBody = challenge.body.trim() ? (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 py-2 text-caption text-faint">
          <Loader2 size={14} className="animate-spin" />
          {t["growth.loading"]}
        </div>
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
    <section className={readingSection}>
      <GrowthSectionHeading title={t["growth.challengeProcess"]}>
        {processEditAction}
      </GrowthSectionHeading>
      {processEditing ? (
        <GrowthCardEditor
          value={processDraft}
          placeholder={t["growth.challengeProcessPlaceholder"]}
          dirty={processDirty}
          saving={processSaving}
          fillHeight={twoColumn}
          minHeightClassName="min-h-[240px]"
          markdown={{ editorRef: processEditorRef }}
          onChange={setProcessDraft}
          onSave={(body) => void saveProcess(body)}
          onCancel={exitProcessEdit}
        />
      ) : (
        <div className={readingBody}>{processBody}</div>
      )}
    </section>
  );

  const reflectionSection = isSettled ? (
    <section className={readingSection}>
      <GrowthSectionHeading title={t["growth.challengeReflection"]}>
        {reflectionEditAction}
      </GrowthSectionHeading>
      {reflectionEditing ? (
        <GrowthCardEditor
          value={reflectionDraft}
          placeholder={t["growth.challengeReflectionPlaceholder"]}
          dirty={reflectionDirty}
          saving={reflectionSaving}
          fillHeight={twoColumn}
          minHeightClassName="min-h-[180px]"
          onChange={setReflectionDraft}
          onSave={() => void saveReflection()}
          onCancel={exitReflectionEdit}
        />
      ) : (
        <div className={readingBody}>{reflectionBody}</div>
      )}
    </section>
  ) : null;

  const sideSections = (
    <>
      <SectionCard
        title={t["growth.challenge.tasks"]}
        count={challengeTasks.length}
        tintColor={tagColor("green")}
        className={twoColumn ? "flex min-h-0 flex-1 flex-col" : ""}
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
        bodyClassName={twoColumn ? "min-h-0 flex-1 overflow-y-auto p-3" : "p-3"}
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

      {linked.length > 0 && (
        <SectionCard
          title={t["growth.challengeArtifacts"]}
          count={linked.length}
          tintColor={tagColor("gold")}
          className={twoColumn ? "flex min-h-0 flex-1 flex-col" : ""}
          bodyClassName={twoColumn ? "min-h-0 flex-1 overflow-y-auto p-3" : "p-3"}
        >
          <div>
            {linked.map((artifact) => (
              <ItemRow
                key={artifact.id}
                onPrimaryClick={() => onOpenArtifact(artifact)}
                leading={
                  <span className="flex flex-shrink-0 items-center gap-1.5">
                    {artifact.cover && (
                      <img
                        src={growthCoverUrl(artifact.cover)}
                        alt=""
                        className="h-6 w-10 rounded-chip object-cover"
                      />
                    )}
                    <Badge variant="outline" className="flex-shrink-0">
                      {t[ARTIFACT_KIND_KEYS[artifact.kind]]}
                    </Badge>
                  </span>
                }
                title={<span className="truncate">{artifact.title}</span>}
                meta={
                  <span className="flex-shrink-0 text-caption tabular-nums text-faint">
                    {artifact.createdOn ?? localDateFromStamp(artifact.createdAt)}
                  </span>
                }
              />
            ))}
          </div>
        </SectionCard>
      )}
    </>
  );

  return (
    <>
      <Modal
        open={open}
        onClose={requestClose}
        title={t["growth.challengeDetailTitle"]}
        layout="document"
        position="center"
        headerActions={
          <>
            <Button
              variant="ghost"
              size="icon-sm"
              title={t["growth.edit"]}
              aria-label={t["growth.edit"]}
              onClick={() => onEdit(challenge)}
            >
              <Pencil size={15} />
            </Button>
            {challenge.status === "open" && (
              <Button
                variant="ghost"
                size="icon-sm"
                title={t["growth.challengeResolve"]}
                aria-label={t["growth.challengeResolve"]}
                onClick={() => onResolve(challenge)}
              >
                <Flag size={15} />
              </Button>
            )}
          </>
        }
      >
        <div
          ref={bodyRef}
          className={`w-full ${twoColumn ? "flex h-full min-h-0 flex-col" : ""}`}
        >
          {twoColumn ? (
            <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] grid-cols-[minmax(0,1fr)_380px] gap-6">
              <div className="flex min-h-0 flex-col gap-4">
                {summaryCard}
                {processSection}
                {reflectionSection}
              </div>
              <div className="flex min-h-0 flex-col gap-4">{sideSections}</div>
            </div>
          ) : (
            <div className="space-y-6">
              {summaryCard}
              {processSection}
              {reflectionSection}
              {sideSections}
            </div>
          )}
        </div>
      </Modal>
      <ConfirmDialog
        open={discardOpen}
        title={t["growth.cardEditorDiscardTitle"]}
        message={t["growth.cardEditorDiscardMessage"]}
        confirmLabel={t["growth.cardEditorDiscardConfirm"]}
        variant="default"
        onConfirm={discardAndClose}
        onClose={() => setDiscardOpen(false)}
      />
    </>
  );
}
