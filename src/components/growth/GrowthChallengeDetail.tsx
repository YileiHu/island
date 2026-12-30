import { useContext, useId, useMemo, type Ref } from "react";
import { ObjectActions } from "../../lib/useObjectActions";
import { useObjectRelations } from "../../lib/useObjectRelations";
import { objectKey } from "../../lib/objects";
import { RelationDialogs, RelationRows } from "../ObjectRelations";
import RetryNotice from "../RetryNotice";
import { SkeletonRows } from "../Skeleton";
import { growthFieldBinding, GrowthTextSection, useGrowthDraftGuard, useGrowthField, type LeaveGuard } from "./GrowthTextSection";
import FlipList from "../FlipList";
import EmptyState from "../EmptyState";
import { gradeColor, type PaletteColor } from "../../lib/colors";
import { levelGrade } from "../../lib/growth";
import Badge from "../Badge";
import DisplayTitle from "../DisplayTitle";
import { seasonTitleStyle } from "../../lib/displayTitle";
import { useT } from "../../i18n";
import GrowthDetailLayout, { RelatedCard, GrowthDetailFacts, DetailFact, LinkedCapabilityFact } from "./GrowthDetailLayout";
import GrowthGradeMark from "./GrowthGradeMark";
import { Relief, SurveyFlag } from "./GrowthRankProgress";
import RelatedArtifacts from "./RelatedArtifacts";
import { localDateFromStamp } from "../../lib/dates";
import type {
  ObjectRelation,
  GrowthArtifact,
  GrowthChallenge,
  GrowthTask,
} from "../../shared/models";
import { CHALLENGE_STATUS_KEYS } from "./labels";
import type { GrowthTaskDefaults } from "./types";
import GrowthTaskRow from "./GrowthTaskRow";
import { ChallengeStatusIcon } from "./GrowthBadges";
import { useGrowthTaskActions } from "./useGrowthTaskActions";
import desk from "../Desk.module.css";
import styles from "./ChallengeLog.module.css";

export type ChallengeLeaveGuard = LeaveGuard;

/** The flag marks a pass, independently of how many tasks were checked off. */
function Campsite({ status, ink }: { status: GrowthChallenge["status"]; ink: string }) {
  const firelight = useId();
  const lit = status === "open" || status === "passed";
  return (
    <svg aria-hidden className={styles.camp} viewBox="0 -14 440 216" fill="currentColor">
      <Relief />
      <path className={styles.stars} fill="var(--foil)"
        d="m48 23 1.5 5L54 30l-4.5 1.5L48 37l-1.5-5.5L42 30l4.5-2ZM133 4l1 3 3 1-3 1-1 4-1-4-3-1 3-1Zm190 3 1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" />
      {status === "passed" && (
        <g transform="translate(386 34)" className="text-success">
          <SurveyFlag moving={false} />
        </g>
      )}
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* A dark bank, a low fire and the guy lines in front of the printed ridge. */}
        <path opacity=".16" d="M16 177L84 156l51 7 54-18 75 6 36-8 57 8 56 29-160 6-53-5-77 5Z" />
        <path opacity=".5" d="M28 180l48-6 56 3 100-12 46 3 43-6 87 16-113 3-147 5Z" />
        <g fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M121 179l55-64 64-15 78 72m-142-61v13m64-28v9m-120 68 2 9m196-15-1 8" />
          <path d="M63 187h49m19 8h23m19-3h70m20-6h61m21 3h32" opacity=".58" />
        </g>
        <g fill="currentColor" stroke="currentColor" strokeWidth="2" style={{ color: ink }}>
          <path fill="var(--stock)" d="M135 178q27-31 41-63l64-15q19 40 59 71l-83 8Z" />
          <path fillOpacity=".78" d="M176 115l64-15q19 40 59 71l-83 8q-24-26-40-64Z" />
          <path fillOpacity=".16" d="M176 115q-14 32-41 63h81q-24-26-40-63Z" />
        </g>
        <path d="M158 178q15-26 18-55 2 30 23 55Z" />
        <path d="M183 121q26-7 53-15M217 169l70-5M215 118q11 27 31 48M226 168l-11-15m22 13-18-23"
          fill="none" stroke="var(--stock)" strokeWidth="1.7" opacity=".66" />
        <path d="M64 175l26-3-4 5Zm34 1-21-5-2 4Z" />
        {lit && (
          <>
            <defs>
              <radialGradient id={firelight}>
                <stop stopColor="rgb(var(--warning))" stopOpacity=".6" />
                <stop offset=".36" stopColor="rgb(var(--warning))" stopOpacity=".22" />
                <stop offset="1" stopColor="rgb(var(--warning))" stopOpacity="0" />
              </radialGradient>
            </defs>
            <ellipse cx="80" cy="166" rx="84" ry="38" fill={`url(#${firelight})`} opacity="var(--grain)" />
            <path d="M80 171c-15-3-10-13-11-18l7 6q-2-11 8-20c-3 12 18 26-4 32Z" fill="rgb(var(--warning))" />
            <path d="M80 169q-8-2 0-12 8 12 0 12Z" fill="var(--glint)" />
            <path d="M78 131c-21-14 8-17-8-30S31 90 54 64m-10 27q-10-9-1-17"
              fill="none" stroke="currentColor" strokeWidth="2.5" opacity=".44" />
          </>
        )}
      </g>
    </svg>
  );
}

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
    <header className={styles.heading}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 text-control font-medium text-secondary">
        <span className={styles.stamp} data-status={challenge.status}>
          <Badge variant="outline" style={{ color: "inherit" }}>
            <ChallengeStatusIcon value={challenge.status} />
            {t[CHALLENGE_STATUS_KEYS[challenge.status]]}
          </Badge>
        </span>
        <span className="inline-flex items-center gap-2">
          {t["growth.challengeDifficulty"]}
          <GrowthGradeMark level={challenge.difficultyLevel} variant="chip" title={t["growth.challengeDifficulty"]} />
        </span>
      </div>
      <DisplayTitle as="h2" tier="l" glowColor={gradePalette.tint} title={challenge.title}
        className="min-w-0 text-primary [overflow-wrap:anywhere] [text-wrap:balance]">
        {challenge.title}
      </DisplayTitle>
      <Campsite status={challenge.status} ink={gradePalette.name} />
    </header>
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
        aside={(
          <>
            {taskSection}
            {!parked && actions && <ChallengeMaterials key={JSON.stringify([actions.relationScope, challenge.uid])}
              uid={challenge.uid} palette={gradePalette} />}
            <RelatedArtifacts palette={gradePalette} title={t["growth.challengeArtifacts"]} items={linked} onOpen={onOpenArtifact} onCreate={onNewArtifact} />
          </>
        )}
      >
        <article className={styles.board}>
          <span aria-hidden className={styles.clip}><span /></span>
          <div className={`${desk.stock} ${styles.sheet}`}>
            <div className="mx-auto min-w-0 max-w-[800px]">
              {heading}
              <div className={styles.facts}>{facts}</div>
              <div className="space-y-6">
                <GrowthTextSection field={description} title={t["growth.challengeDescription"]}
                  edit={t["growth.descriptionEdit"]} placeholder={t["growth.challengeDescriptionPlaceholder"]} />
                <GrowthTextSection field={body} title={t["growth.challengeProcess"]} edit={t["growth.challengeProcessEdit"]}
                  placeholder={t["growth.challengeProcessPlaceholder"]} empty={t["growth.challengeProcessEmpty"]} />
                {isSettled && <GrowthTextSection field={reflection} title={t["growth.challengeReflection"]}
                  edit={t["growth.challengeReflectionEdit"]} placeholder={t["growth.challengeReflectionPlaceholder"]}
                  empty={t["growth.challengeReflectionEmpty"]} />}
              </div>
            </div>
          </div>
        </article>
      </GrowthDetailLayout>
      {confirmation}
    </>
  );
}

function ChallengeMaterials({ uid, palette }: { uid: string; palette: PaletteColor }) {
  const { t } = useT();
  const relations = useObjectRelations({ ref: { kind: "challenge", uid } });
  const { result, failed, pending, refresh, setPicking, setUnlink } = relations;
  const materials = useMemo(() => {
    const items = new Map<string, ObjectRelation>();
    for (const row of result?.rows ?? []) {
      if ((!row.other.hint && row.other.ref.kind !== "media") || (row.source !== "manual" && row.source !== "outgoing")) continue;
      const key = objectKey(row.other.ref);
      // Keep the manual pair available even when the text also cites this file.
      if (row.pair || !items.has(key)) items.set(key, row);
    }
    return Array.from(items.values());
  }, [result]);
  return <>
    <RelatedCard title={t["relations.materials"]} palette={palette} count={result ? materials.length : ""}
      add={{ label: t["relations.addMaterial"], disabled: !result, onClick: () => setPicking(true) }}>
      {!materials.length && pending && <SkeletonRows />}
      {(failed || result?.incomplete) && <RetryNotice message={t[failed ? "relations.failed" : "relations.partial"]}
        onRetry={() => void refresh()} />}
      {result && !pending && !failed && !result.incomplete && !materials.length && <EmptyState size="card" text={t["relations.noMaterials"]} />}
      <RelationRows rows={materials} setUnlink={setUnlink} compact />
    </RelatedCard>
    <RelationDialogs relations={relations} filesOnly />
  </>;
}
