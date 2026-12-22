import { useContext, type Ref } from "react";
import { ObjectActions } from "../../lib/useObjectActions";
import { useObjectRelations } from "../../lib/useObjectRelations";
import { objectKey } from "../../lib/objects";
import { RelationDialogs, RelationRow } from "../ObjectRelations";
import RetryNotice from "../RetryNotice";
import { SkeletonRows } from "../Skeleton";
import { growthFieldBinding, GrowthTextSection, useGrowthDraftGuard, useGrowthField, type LeaveGuard } from "./GrowthTextSection";
import FlipList from "../FlipList";
import EmptyState from "../EmptyState";
import { gradeColor, type PaletteColor } from "../../lib/colors";
import { levelGrade } from "../../lib/growth";
import Badge from "../Badge";
import { seasonTitleStyle } from "../../lib/displayTitle";
import { useT } from "../../i18n";
import GrowthDetailLayout, { GrowthDetailHeading, RelatedCard, GrowthDetailFacts, DetailFact, LinkedCapabilityFact } from "./GrowthDetailLayout";
import RelatedArtifacts from "./RelatedArtifacts";
import { localDateFromStamp } from "../../lib/dates";
import type {
  ObjectRelation,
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

export type ChallengeLeaveGuard = LeaveGuard;

interface Props {
  parked?: boolean;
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

export default function GrowthChallengeDetail({
  parked,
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
  const bind = growthFieldBinding(challenge, onUpdated,
    (id, patch) => window.desktop.updateGrowthChallenge(id, patch), state => state.challenges);
  const description = useGrowthField(bind("description"), true);
  const body = useGrowthField(bind("body"), true);
  const reflection = useGrowthField(bind("reflection"), true);
  const confirmation = useGrowthDraftGuard([description, body, reflection], guard);
  const { togglingIds, toggle } = useGrowthTaskActions(onChanged, onTaskToggled);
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
  const actions = useContext(ObjectActions);
  const gradePalette = gradeColor(levelGrade(challenge.difficultyLevel));
  const facts = (
    <GrowthDetailFacts>
      <LinkedCapabilityFact item={challenge} level={capabilityLevel} onOpen={onOpenCapability} />
      <DetailFact label={t["growth.challengeSeason"]}>
        <span className="min-w-0">{challenge.seasonTitle}</span>
      </DetailFact>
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
            {!parked && actions && <ChallengeMaterials key={JSON.stringify([actions.relationScope, challenge.uid])}
              uid={challenge.uid} palette={gradePalette} />}
            <RelatedArtifacts palette={gradePalette} title={t["growth.challengeArtifacts"]} items={linked} onOpen={onOpenArtifact} onCreate={onNewArtifact} />
          </>
        )}
      >
        <div className="space-y-6 [&_h2]:[font-family:var(--font-display)]">
          <GrowthTextSection field={description} title={t["growth.challengeDescription"]}
            edit={t["growth.descriptionEdit"]} placeholder={t["growth.challengeDescriptionPlaceholder"]} />
          <GrowthTextSection field={body} title={t["growth.challengeProcess"]} edit={t["growth.challengeProcessEdit"]}
            placeholder={t["growth.challengeProcessPlaceholder"]} empty={t["growth.challengeProcessEmpty"]} />
          {isSettled && <GrowthTextSection field={reflection} title={t["growth.challengeReflection"]}
            edit={t["growth.challengeReflectionEdit"]} placeholder={t["growth.challengeReflectionPlaceholder"]}
            empty={t["growth.challengeReflectionEmpty"]} />}
        </div>
      </GrowthDetailLayout>
      {confirmation}
    </>
  );
}

function ChallengeMaterials({ uid, palette }: { uid: string; palette: PaletteColor }) {
  const { t } = useT();
  const relations = useObjectRelations({ ref: { kind: "challenge", uid } });
  const { result, failed, pending, refresh, setPicking, setUnlink } = relations;
  const materials = new Map<string, ObjectRelation>();
  for (const row of result?.rows ?? []) {
    if ((!row.other.hint && row.other.ref.kind !== "media") || (row.source !== "manual" && row.source !== "outgoing")) continue;
    const key = objectKey(row.other.ref);
    // Keep the manual pair available for unlinking even when the text also cites this file.
    if (row.pair || !materials.has(key)) materials.set(key, row);
  }
  return <>
    <RelatedCard title={t["relations.materials"]} palette={palette} count={result ? materials.size : ""}
      add={{ label: t["relations.addMaterial"], disabled: !result, onClick: () => setPicking(true) }}>
      {!result && pending && <SkeletonRows />}
      {(failed || result?.incomplete) && <RetryNotice message={t[failed ? "relations.failed" : "relations.partial"]}
        onRetry={() => void refresh()} />}
      {result && !result.incomplete && !materials.size && <EmptyState size="card" text={t["relations.noMaterials"]} />}
      {Array.from(materials, ([key, item]) => <RelationRow key={key} item={item} setUnlink={setUnlink} compact />)}
    </RelatedCard>
    <RelationDialogs relations={relations} filesOnly />
  </>;
}
