import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Flag, Loader2, Plus, Pencil } from "lucide-react";
import Modal from "../Modal";
import Button from "../Button";
import Badge from "../Badge";
import ConfirmDialog from "../ConfirmDialog";
import ItemRow from "../ItemRow";
import EmptyState from "../EmptyState";
import SectionCard from "../SectionCard";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { growthCoverUrl } from "../../lib/growth";
import GrowthGradeMark from "./GrowthGradeMark";
import GrowthDisplayTitle from "./GrowthDisplayTitle";
import GrowthCardEditor from "./GrowthCardEditor";
import { tagColor, type TagColorKey } from "../../lib/colors";
import { localDateFromStamp } from "../../lib/dates";
import type {
  GrowthArtifact,
  GrowthChallenge,
  GrowthSeason,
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
  /** Seasons, used to tint the summary card with the challenge's season. */
  seasons: GrowthSeason[];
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
    <p className="whitespace-pre-wrap text-body leading-relaxed text-secondary">{children}</p>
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
  seasons,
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
  const twoColumn = width >= 900;
  const [processEditing, setProcessEditing] = useState(false);
  const [processDraft, setProcessDraft] = useState("");
  const [processSaving, setProcessSaving] = useState(false);
  const [reflectionEditing, setReflectionEditing] = useState(false);
  const [reflectionDraft, setReflectionDraft] = useState("");
  const [reflectionSaving, setReflectionSaving] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const processEditRef = useRef<HTMLButtonElement>(null);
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

  const season =
    challenge.seasonId !== null
      ? seasons.find((item) => item.id === challenge.seasonId) ?? null
      : null;
  const seasonPalette = season ? tagColor(season.theme as TagColorKey) : tagColor("slate");

  const processDirty = processEditing && processDraft !== challenge.body;
  const reflectionDirty = reflectionEditing && reflectionDraft !== challenge.reflection;
  const editorDirty = processDirty || reflectionDirty;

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
    if (editorDirty) {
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

  const saveProcess = async () => {
    if (processSaving) return;
    setProcessSaving(true);
    try {
      const updated = await window.desktop.updateGrowthChallenge(challenge.id, {
        body: processDraft,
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
  const editBodyClassName = twoColumn ? "flex min-h-0 flex-1 flex-col p-0" : "p-0";
  const displayBodyClassName = twoColumn
    ? "min-h-0 flex-1 overflow-y-auto p-3"
    : "p-3";

  const summaryCard = (
    <SectionCard
      title={challenge.title}
      showHeader={false}
      tintScope="full"
      tintColor={seasonPalette}
      className="flex-shrink-0"
      bodyClassName="space-y-3 p-4"
      style={{ borderColor: seasonPalette.name, borderWidth: 2 }}
    >
      <div className="flex min-w-0 flex-wrap items-start gap-2">
        <GrowthDisplayTitle
          tier="s"
          glowColor={seasonPalette.bar}
          className="text-primary break-words"
        >
          {challenge.title}
        </GrowthDisplayTitle>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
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
      </div>

      {challenge.description.trim() && (
        <p
          className="whitespace-pre-wrap border-l-2 pl-3 text-body leading-relaxed text-primary"
          style={{ borderColor: seasonPalette.bar }}
        >
          {challenge.description}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
        {challenge.capabilityName && (
          <div className="min-w-0">
            <dt className="text-caption text-faint">{t["growth.challengeCapability"]}</dt>
            <dd className="mt-0.5 flex min-w-0 items-center gap-0.5">
              <span className="truncate text-caption text-secondary">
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
            <dt className="text-caption text-faint">{t["growth.challengeSeason"]}</dt>
            <dd className="mt-0.5 truncate text-caption text-secondary">
              {challenge.seasonTitle}
            </dd>
          </div>
        )}
        <div className="min-w-0">
          <dt className="text-caption text-faint">{t["growth.challengeCreatedOn"]}</dt>
          <dd className="mt-0.5 text-caption tabular-nums text-secondary">
            {localDateFromStamp(challenge.createdAt)}
          </dd>
        </div>
        {challenge.resolvedOn && (
          <div className="min-w-0">
            <dt className="text-caption text-faint">{t["growth.challengeResolvedOn"]}</dt>
            <dd className="mt-0.5 text-caption tabular-nums text-secondary">
              {challenge.resolvedOn}
            </dd>
          </div>
        )}
      </dl>

      {challenge.criteria.trim() && (
        <div className="rounded-card border border-strong/40 p-3">
          <span className="block text-caption font-medium text-muted">
            {t["growth.challengeCriteria"]}
          </span>
          <div className="mt-1">
            <Paragraph>{challenge.criteria}</Paragraph>
          </div>
        </div>
      )}
    </SectionCard>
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

  const processCard = (
    <SectionCard
      title={t["growth.challengeProcess"]}
      headerActions={processEditAction}
      className={twoColumn ? "flex min-h-0 flex-1 flex-col" : ""}
      bodyClassName={processEditing ? editBodyClassName : displayBodyClassName}
    >
      {processEditing ? (
        <GrowthCardEditor
          value={processDraft}
          placeholder={t["growth.challengeProcessPlaceholder"]}
          hint={t["growth.markdownHint"]}
          dirty={processDirty}
          saving={processSaving}
          fillHeight={twoColumn}
          minHeightClassName="min-h-[240px]"
          onChange={setProcessDraft}
          onSave={() => void saveProcess()}
          onCancel={exitProcessEdit}
        />
      ) : (
        processBody
      )}
    </SectionCard>
  );

  const reflectionCard = isSettled ? (
    <SectionCard
      title={t["growth.challengeReflection"]}
      headerActions={reflectionEditAction}
      className={twoColumn ? "flex min-h-0 flex-1 flex-col" : ""}
      bodyClassName={reflectionEditing ? editBodyClassName : displayBodyClassName}
    >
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
        reflectionBody
      )}
    </SectionCard>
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
        bodyClassName={twoColumn ? "min-h-0 flex-1 overflow-y-auto p-2" : "p-2"}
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
          bodyClassName={twoColumn ? "min-h-0 flex-1 overflow-y-auto p-2" : "p-2"}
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
                        className="h-6 w-10 rounded-control object-cover"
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
              <div className="flex min-h-0 flex-col gap-3">
                {summaryCard}
                {processCard}
                {reflectionCard}
              </div>
              <div className="flex min-h-0 flex-col gap-3">{sideSections}</div>
            </div>
          ) : (
            <div className="space-y-5">
              {summaryCard}
              {processCard}
              {reflectionCard}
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
