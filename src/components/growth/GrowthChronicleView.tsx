import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ExternalLink, NotebookText, Pencil, Plus, Sprout, Trash2 } from "lucide-react";
import Badge from "../Badge";
import Button from "../Button";
import ChipTabs from "../ChipTabs";
import ConfirmDialog from "../ConfirmDialog";
import EmptyState from "../EmptyState";
import RetryNotice from "../RetryNotice";
import ItemRow from "../ItemRow";
import SectionCard from "../SectionCard";
import SelectButton from "../SelectButton";
import { Skeleton, SkeletonRows } from "../Skeleton";
import { useElementSize } from "../useElementSize";
import { useContextMenu } from "../../lib/useContextMenu";
import { useToast } from "../../lib/toast";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import { useT } from "../../i18n";
import { dateKey, localDateFromStamp, monthLabel } from "../../lib/dates";
import type {
  DiaryActivityEntry,
  DiaryEntrySummary,
  GrowthAnnualNote,
  GrowthArtifact,
  GrowthCapability,
  GrowthChallenge,
  GrowthChronicleEntry,
  GrowthDomain,
  GrowthSeason,
  GrowthSnapshot,
  GrowthTasksPayload,
} from "../../shared/models";
import {
  capabilitiesAtYearEnd,
  domainRadarAxes,
  growthCoverUrl,
  seasonOrdinalOf,
  seasonTimeline,
  yearCurve,
  type CurvePoint,
} from "../../lib/growth";
import { seasonQuarterOf, type SeasonQuarter } from "../../shared/seasonQuarter";
import { readDiaryArchive, writeDiaryArchive } from "../../lib/diaryCache";
import GrowthCurveChart from "./GrowthCurveChart";
import GrowthDiaryHeatmap from "./GrowthDiaryHeatmap";
import GrowthEmptyGuide from "./GrowthEmptyGuide";
import GrowthRadar, { type RadarAxis } from "./GrowthRadar";
import GrowthSeasonRankTile, { GrowthSeasonSlotPlaceholder } from "./GrowthSeasonRankTile";
import GrowthSectionHeading from "./GrowthSectionHeading";
import GrowthDisplayTitle from "./GrowthDisplayTitle";
import GrowthAnnualModal from "./GrowthAnnualModal";
import GrowthChronicleEntryModal from "./GrowthChronicleEntryModal";
import { ARTIFACT_KIND_KEYS } from "./labels";

const artifactDateKey = (artifact: GrowthArtifact): string =>
  artifact.createdOn ?? localDateFromStamp(artifact.createdAt);

interface YearStats {
  score: number | null;
  delta: number | null;
  upgrades: number;
  passed: number;
  resolved: number;
  capabilityCount: number;
  moments: number;
  artifacts: number;
  seasons: number;
  tasksDone: number;
  diaryEntries: number | null;
  diaryChars: number | null;
  diaryDays: number | null;
}

interface Props {
  /** Bumped by the module root after every write, so the timeline refetches. */
  version: number;
  seasons: GrowthSeason[];
  challenges: GrowthChallenge[];
  artifacts: GrowthArtifact[];
  annualNotes: GrowthAnnualNote[];
  chronicleEntries: GrowthChronicleEntry[];
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  tasks: GrowthTasksPayload;
  /** Jump to the season page with that season selected. */
  onOpenSeason: (seasonId: number) => void;
  onOpenArtifact: (artifact: GrowthArtifact) => void;
  onDeleteArtifact: (artifact: GrowthArtifact) => void;
  onChanged: () => void;
  diaryReady?: boolean;
  /** A private diary vault exists but is locked: show activity metadata only. */
  diaryLocked?: boolean;
  diaryVaultPath?: string;
  onOpenToday: () => void;
  onOpenDiaryEntry: (entry: DiaryEntrySummary) => void;
}

/** The year a season touches, so a season is shown in every year it spans. */
function seasonInYear(season: GrowthSeason, year: number | null): boolean {
  if (year === null) return true;
  return season.startDate <= `${year}-12-31` && season.endDate >= `${year}-01-01`;
}

function entryYear(entry: GrowthChronicleEntry): number {
  return Number(entry.month.slice(0, 4));
}

/** Entries arrive newest month first; group while preserving that order. */
function monthGroups(entries: GrowthChronicleEntry[]) {
  const groups: { month: string; items: GrowthChronicleEntry[] }[] = [];
  const index = new Map<string, number>();
  for (const entry of entries) {
    const at = index.get(entry.month);
    if (at === undefined) {
      index.set(entry.month, groups.length);
      groups.push({ month: entry.month, items: [entry] });
    } else {
      groups[at].items.push(entry);
    }
  }
  return groups;
}

/** One work row; the year card's works block reuses the old artifact list row. */
function ArtifactRow({
  artifact,
  onOpen,
  onDelete,
}: {
  artifact: GrowthArtifact;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const { t } = useT();
  return (
    <ItemRow
      className="text-caption"
      multiline
      onPrimaryClick={onOpen}
      menuItems={[
        ...(artifact.url
          ? [{
              label: t["growth.artifactOpenLink"],
              icon: <ExternalLink size={14} />,
              onClick: () => void window.desktop.openUrl(artifact.url),
            }]
          : []),
        {
          label: t["menu.delete"],
          icon: <Trash2 size={14} />,
          danger: true,
          onClick: onDelete,
        },
      ]}
      leading={
        <span className="flex flex-shrink-0 items-center gap-1.5">
          {artifact.cover && (
            <img
              src={growthCoverUrl(artifact.cover)}
              alt=""
              className="h-10 w-16 rounded-control object-cover"
            />
          )}
          <Badge
            variant="outline"
            className="flex-shrink-0"
            style={{ color: "rgb(var(--c-faint))" }}
          >
            {t[ARTIFACT_KIND_KEYS[artifact.kind]]}
          </Badge>
        </span>
      }
      title={
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-body font-medium text-primary">{artifact.title}</span>
          {artifact.capabilityName && (
            <span className="truncate text-caption text-tertiary">{artifact.capabilityName}</span>
          )}
        </span>
      }
      meta={
        <span className="flex-shrink-0 tabular-nums text-caption text-faint">
          {artifactDateKey(artifact)}
        </span>
      }
    />
  );
}

/**
 * The year's title strip. Actions live in the module toolbar; the year uses
 * the shared display title and an accent glow so it reads as the page's
 * anchor. Keying the heading replays the rise animation on year changes.
 */
function YearHero({ year }: { year: number }) {
  return (
    <header className="relative isolate min-w-0">
      <svg aria-hidden className="pointer-events-none absolute -left-4 -top-5 -z-10 h-[110px] w-[220px] max-w-full text-[var(--accent-text)]" viewBox="0 0 220 110">
        <g transform={`rotate(${-18 + year % 9} 110 55)`} fill="none" stroke="currentColor">
          {[0, 1, 2].map((orbit) => (
            <ellipse key={orbit} cx={110} cy={55} rx={84 + orbit * 10} ry={27 + orbit * 7}
              strokeWidth=".8" opacity={orbit === 1 ? .23 : .11} />
          ))}
          {[0, 1, 2, 3].map((quarter) => {
            const theta = ((year * 17 + quarter * 90) % 360) * Math.PI / 180;
            return <circle key={quarter} cx={110 + 94 * Math.cos(theta)} cy={55 + 34 * Math.sin(theta)}
              r={quarter === 0 ? 2.4 : 1.5} fill="currentColor" stroke="none" opacity=".6" />;
          })}
        </g>
      </svg>
      <GrowthDisplayTitle
        key={year}
        as="h2"
        tier="xl"
        glowColor="var(--accent)"
        className="growth-rise text-primary"
      >
        {year}
      </GrowthDisplayTitle>
    </header>
  );
}

function YearStatsGroup({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: ReactNode }[];
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <h3 className="text-control font-medium text-secondary">{title}</h3>
      <dl className="space-y-1">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-baseline justify-between gap-3 text-caption"
          >
            <dt className="min-w-0 truncate text-tertiary">{row.label}</dt>
            <dd className="flex-shrink-0 tabular-nums text-secondary">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Grouped three-column year table: ability / records / diary. */
function YearStatsTable({ stats, year }: { stats: YearStats; year: number }) {
  const { t, lang } = useT();
  const number = (value: number) =>
    value.toLocaleString(lang === "zh" ? "zh-CN" : "en-US");
  const scoreValue =
    stats.score === null ? (
      "—"
    ) : (
      <>
        {Math.round(stats.score)}
        {stats.delta !== null && (
          <span className="ml-1 text-faint">
            ({stats.delta >= 0 ? "+" : ""}
            {stats.delta.toFixed(1)})
          </span>
        )}
      </>
    );
  const passedValue = stats.resolved === 0 ? "—" : `${stats.passed} / ${stats.resolved}`;
  const diaryEntries =
    stats.diaryEntries === null ? "—" : number(stats.diaryEntries);
  const diaryChars = stats.diaryChars === null ? "—" : number(stats.diaryChars);
  const diaryDays = stats.diaryDays === null ? "—" : number(stats.diaryDays);

  return (
    <section className="min-w-0">
      <GrowthSectionHeading title={`${year} · ${t["growth.chronicle.statsTitle"]}`} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,140px),1fr))] gap-6">
        <YearStatsGroup
          title={t["growth.chronicle.statsGroupAbility"]}
          rows={[
            { label: t["growth.chronicle.statsScore"], value: scoreValue },
            { label: t["growth.chronicle.statsUpgrades"], value: stats.upgrades },
            { label: t["growth.chronicle.statsPassed"], value: passedValue },
            { label: t["growth.chronicle.statsCapabilities"], value: stats.capabilityCount },
          ]}
        />
        <YearStatsGroup
          title={t["growth.chronicle.statsGroupRecords"]}
          rows={[
            { label: t["growth.chronicle.statsMoments"], value: stats.moments },
            { label: t["growth.chronicle.statsArtifacts"], value: stats.artifacts },
            { label: t["growth.chronicle.statsSeasons"], value: stats.seasons },
            { label: t["growth.chronicle.statsTasks"], value: stats.tasksDone },
          ]}
        />
        <YearStatsGroup
          title={t["growth.chronicle.statsGroupDiary"]}
          rows={[
            { label: t["growth.chronicle.statsDiaryEntries"], value: diaryEntries },
            { label: t["growth.chronicle.statsDiaryChars"], value: diaryChars },
            { label: t["growth.chronicle.statsDiaryDays"], value: diaryDays },
          ]}
        />
      </div>
    </section>
  );
}

function ChronicleEventsCard({
  filtered,
  entries,
  onAddEntry,
  onEditEntry,
  onDeleteEntry,
}: {
  filtered: boolean;
  entries: GrowthChronicleEntry[];
  onAddEntry: () => void;
  onEditEntry: (entry: GrowthChronicleEntry) => void;
  onDeleteEntry: (entry: GrowthChronicleEntry) => void;
}) {
  const { t, lang } = useT();
  const groups = useMemo(() => monthGroups(entries), [entries]);
  const entryMenu = (entry: GrowthChronicleEntry) => [
    {
      label: t["growth.chronicle.editEntry"],
      icon: <Pencil size={14} />,
      onClick: () => onEditEntry(entry),
    },
    {
      label: t["menu.delete"],
      icon: <Trash2 size={14} />,
      danger: true,
      onClick: () => onDeleteEntry(entry),
    },
  ];

  return (
    <SectionCard
      title={t["growth.chronicle.yearEvents"]}
      count={entries.length}
      bodyClassName="min-h-0 flex-1 overflow-y-auto p-3"
      className="flex max-h-[520px] min-w-0 flex-col"
    >
      {filtered && !groups.length ? (
        <EmptyState size="card" text={t["growth.chronicle.emptyMonth"]} />
      ) : groups.length === 0 ? (
        <div className="flex h-full min-h-[120px] items-center justify-center p-2">
          <Button variant="secondary" size="sm" onClick={onAddEntry}>
            <Plus size={13} />
            {t["growth.chronicle.addFirstEntry"]}
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.month}>
              <div className="flex items-center gap-2 px-2">
                <span className="text-control font-semibold text-secondary">
                  {monthLabel(group.month, lang, "short")}
                </span>
                <span className="text-caption tabular-nums text-faint">
                  {group.items.length}
                </span>
              </div>
              <ul className="ml-3 mt-1 border-l border-line pl-2">
                {group.items.map((entry) => (
                  <li key={entry.id}>
                    <ItemRow
                      multiline
                      onPrimaryClick={() => onEditEntry(entry)}
                      menuItems={entryMenu(entry)}
                      leading={<span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
                      title={<span className="leading-relaxed">{entry.text}</span>}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function ChronicleWorksCard({
  filtered,
  artifacts,
  onOpenArtifact,
  onDeleteArtifact,
}: {
  filtered: boolean;
  artifacts: GrowthArtifact[];
  onOpenArtifact: (artifact: GrowthArtifact) => void;
  onDeleteArtifact: (artifact: GrowthArtifact) => void;
}) {
  const { t } = useT();
  return (
    <SectionCard
      title={t["growth.artifacts"]}
      count={artifacts.length}
      bodyClassName="min-h-0 flex-1 overflow-y-auto p-3"
      className="flex max-h-[520px] min-w-0 flex-col"
    >
      {artifacts.length === 0 ? (
        <EmptyState size="card" text={filtered ? t["growth.chronicle.emptyMonth"] : t["growth.chronicle.emptyArtifacts"]} />
      ) : (
        <ul>
          {artifacts.map((artifact) => (
            <li key={artifact.id}>
              <ArtifactRow
                artifact={artifact}
                onOpen={() => onOpenArtifact(artifact)}
                onDelete={() => onDeleteArtifact(artifact)}
              />
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

function ChronicleCurve({
  selectedMonth,
  title,
  points,
  seasons,
  score,
  delta,
  count,
}: {
  selectedMonth: string | null;
  title: string;
  points: CurvePoint[];
  seasons: GrowthSeason[];
  score: number | null;
  delta: number | null;
  count: number;
}) {
  const { t } = useT();
  return (
    <section className="min-w-0">
      <GrowthSectionHeading title={title} />
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-section font-semibold tabular-nums text-primary">
          {score === null ? "—" : Math.round(score)}
        </span>
        {delta !== null && (
          <span className="text-caption tabular-nums text-secondary">
            {delta >= 0 ? "+" : ""}
            {delta.toFixed(1)}
          </span>
        )}
        <span className="ml-auto text-caption text-faint">
          {t["growth.chronicle.curveCount"].replace("{count}", String(count))}
        </span>
      </div>
      <GrowthCurveChart selectedMonth={selectedMonth} points={points} seasons={seasons} />
    </section>
  );
}

function ChronicleRadar({
  axes,
  frozen,
  year,
}: {
  axes: RadarAxis[];
  frozen: boolean;
  year: number;
}) {
  const { t } = useT();
  return (
    <section className="flex min-w-0 flex-col">
      <GrowthSectionHeading
        title={t["growth.overview.domains"]}
        count={frozen ? t["growth.chronicle.radarFrozen"] : t["growth.chronicle.radarLive"]}
      />
      <div className="flex min-h-0 flex-1 flex-col justify-center">
        {axes.length >= 3 ? (
          <div className="mx-auto aspect-square w-full max-w-[320px]">
            <GrowthRadar
              axes={axes}
              fallbackSize={240}
              replayKey={year}
              ariaLabel={t["growth.domains"]}
            />
          </div>
        ) : (
          <EmptyState size="card" text={t["growth.chronicle.emptyRadar"]} />
        )}
      </div>
    </section>
  );
}

/** Narrow columns on purpose: the badge is the thing being compared, and a
 * 240px column left more empty air between two badges than badge. */
const SEASON_TILE_GRID = "motion-stagger my-auto grid gap-x-2 gap-y-3";
/** Fills the row with as many tiles as fit — the all-years badge wall. */
const SEASON_TILES_AUTO = `${SEASON_TILE_GRID} grid-cols-[repeat(auto-fill,minmax(min(100%,168px),1fr))]`;
/** The year card always shows its four quarters in one row. */
const SEASON_TILES_ROW = `${SEASON_TILE_GRID} grid-cols-4`;
/** Stacked layouts keep two per row so the badges stay readable. */
const SEASON_TILES_PAIR = `${SEASON_TILE_GRID} grid-cols-2`;

/**
 * A year is exactly four quarters. Each season fills the quarter its start date
 * falls in; the rest stay empty slots. Should two seasons ever land in the same
 * quarter (rows snapped from the old free-form dates), the later one wins.
 */
function quarterSlots(seasons: GrowthSeason[]): (GrowthSeason | null)[] {
  const slots: (GrowthSeason | null)[] = [null, null, null, null];
  for (const season of seasonTimeline(seasons)) {
    slots[seasonQuarterOf(season.startDate) - 1] = season;
  }
  return slots;
}

function SeasonTile({
  season,
  allSeasons,
  onOpenSeason,
}: {
  season: GrowthSeason;
  allSeasons: GrowthSeason[];
  onOpenSeason: (seasonId: number) => void;
}) {
  return (
    <GrowthSeasonRankTile
      season={season}
      ordinal={seasonOrdinalOf(allSeasons, season.id)}
      onOpen={() => onOpenSeason(season.id)}
    />
  );
}

function SeasonTiles({
  seasons,
  allSeasons,
  onOpenSeason,
  gridClassName = SEASON_TILES_AUTO,
}: {
  seasons: GrowthSeason[];
  allSeasons: GrowthSeason[];
  onOpenSeason: (seasonId: number) => void;
  gridClassName?: string;
}) {
  return (
    <div className={gridClassName}>
      {seasons.map((season) => (
        <SeasonTile
          key={season.id}
          season={season}
          allSeasons={allSeasons}
          onOpenSeason={onOpenSeason}
        />
      ))}
    </div>
  );
}

/**
 * Single-year dashboard: the ranks keep a titled card like the blocks around
 * them, and always show the year's four quarter slots — a season where one was
 * opened, the empty frame where it was not.
 */
function ChronicleSeasonRanks({
  year,
  seasons,
  allSeasons,
  onOpenSeason,
  gridClassName,
}: {
  year: number;
  seasons: GrowthSeason[];
  allSeasons: GrowthSeason[];
  onOpenSeason: (seasonId: number) => void;
  gridClassName: string;
}) {
  const { t } = useT();
  return (
    <section className="flex min-w-0 flex-col">
      <GrowthSectionHeading title={t["growth.chronicle.seasons"]} count={seasons.length} />
      <div className={gridClassName}>
        {quarterSlots(seasons).map((season, slot) =>
          season ? (
            <SeasonTile
              key={season.id}
              season={season}
              allSeasons={allSeasons}
              onOpenSeason={onOpenSeason}
            />
          ) : (
            <GrowthSeasonSlotPlaceholder
              key={`slot-${slot}`}
              year={year}
              quarter={(slot + 1) as SeasonQuarter}
            />
          ),
        )}
      </div>
    </section>
  );
}

/**
 * All-years view: a badge wall. No card, no year headings — the tiles already
 * carry `Sx` and their date range, so the grid only has to line the badges up.
 */
function SeasonBadgeWall({
  seasons,
  allSeasons,
  emptyText,
  onOpenSeason,
}: {
  seasons: GrowthSeason[];
  allSeasons: GrowthSeason[];
  emptyText: string;
  onOpenSeason: (seasonId: number) => void;
}) {
  if (seasons.length === 0) return <EmptyState size="card" text={emptyText} />;
  return (
    <SeasonTiles
      seasons={seasonTimeline(seasons)}
      allSeasons={allSeasons}
      onOpenSeason={onOpenSeason}
    />
  );
}

export default function GrowthChronicleView({
  version,
  seasons,
  challenges,
  artifacts,
  annualNotes,
  chronicleEntries,
  domains,
  capabilities,
  tasks,
  onOpenSeason,
  onOpenArtifact,
  onDeleteArtifact,
  onChanged,
  diaryReady = false,
  diaryLocked = false,
  diaryVaultPath = "",
  onOpenToday,
  onOpenDiaryEntry,
}: Props) {
  const { t, lang } = useT();
  const showToast = useToast();
  const { onContextMenu } = useContextMenu();
  const [contentRef, { width }] = useElementSize<HTMLDivElement>();
  const wide = width >= 900;
  const pairedSections = wide ? "grid grid-cols-[minmax(0,1fr)_36%] gap-8" : "flex flex-col gap-7";
  const mid = width >= 600;
  const [snapshots, setSnapshots] = useState<GrowthSnapshot[]>([]);
  const [timelineLoaded, setTimelineLoaded] = useState(false);
  const [timelineFailed, setTimelineFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retryTimeline = () => {
    setTimelineFailed(false);
    setAttempt((value) => value + 1);
  };
  // Open on the current year; "all years" remains an explicit choice.
  const [year, setYear] = useState<number | null>(new Date().getFullYear());
  const [annualOpen, setAnnualOpen] = useState(false);
  const [annualYear, setAnnualYear] = useState(() => new Date().getFullYear());
  const [entryModal, setEntryModal] = useState<{
    open: boolean;
    entry: GrowthChronicleEntry | null;
    year: number;
  }>({ open: false, entry: null, year: new Date().getFullYear() });
  const [deletingAnnual, setDeletingAnnual] = useState<GrowthAnnualNote | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<GrowthChronicleEntry | null>(null);
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntrySummary[]>([]);
  const [diaryActivity, setDiaryActivity] = useState<DiaryActivityEntry[]>([]);
  const [diaryStatus, setDiaryStatus] = useState<
    "unavailable" | "loading" | "ready" | "locked" | "error"
  >("unavailable");
  // Vault + year the diary rows belong to. Comparing this during render stops
  // the previous year's heatmap / stats from painting after a year switch.
  const [diaryDataKey, setDiaryDataKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    window.desktop
      .getGrowthTimeline()
      .then((rows) => {
        if (cancelled) return;
        setSnapshots(rows);
        setTimelineLoaded(true);
        setTimelineFailed(false);
      })
      .catch(() => { if (!cancelled) setTimelineFailed(true); });
    return () => { cancelled = true; };
  }, [version, attempt]);

  useEffect(() => {
    if (!diaryVaultPath || year === null) {
      setDiaryEntries([]);
      setDiaryActivity([]);
      setDiaryDataKey(null);
      setDiaryStatus("unavailable");
      return;
    }
    const key = `${diaryVaultPath}\0${year}`;
    if (!diaryReady) {
      if (!diaryLocked) {
        setDiaryEntries([]);
        setDiaryActivity([]);
        setDiaryDataKey(null);
        setDiaryStatus("unavailable");
        return;
      }
      // Locked private vault: date + length metadata only. The main process
      // reads its last unlocked activity index or lists file names; it never
      // touches a diary body, so the heatmap works without the password.
      setDiaryEntries([]);
      setDiaryActivity([]);
      setDiaryDataKey(null);
      setDiaryStatus("loading");
      let cancelled = false;
      window.desktop
        .getDiaryActivity(diaryVaultPath, year)
        .then((result) => {
          if (cancelled) return;
          setDiaryActivity(result.entries);
          setDiaryDataKey(key);
          setDiaryStatus("locked");
        })
        .catch(() => {
          if (cancelled) return;
          setDiaryActivity([]);
          setDiaryDataKey(null);
          setDiaryStatus("error");
        });
      return () => { cancelled = true; };
    }
    setDiaryActivity([]);
    const cached = readDiaryArchive(diaryVaultPath, year)?.result.entries ?? null;
    if (cached) {
      setDiaryEntries(cached);
      setDiaryDataKey(key);
      setDiaryStatus("ready");
    } else {
      setDiaryEntries([]);
      setDiaryDataKey(null);
      setDiaryStatus("loading");
    }
    let cancelled = false;
    window.desktop
      .listDiaryEntries(diaryVaultPath, year)
      .then((result) => {
        if (cancelled) return;
        setDiaryEntries(result.entries);
        setDiaryDataKey(key);
        setDiaryStatus("ready");
        writeDiaryArchive(diaryVaultPath, year, result);
      })
      .catch(() => {
        if (cancelled || cached) return;
        setDiaryEntries([]);
        setDiaryDataKey(null);
        setDiaryStatus("error");
      });
    return () => { cancelled = true; };
  }, [diaryReady, diaryLocked, diaryVaultPath, year, version]);

  const years = useMemo(() => {
    const found = new Set<number>();
    found.add(new Date().getFullYear());
    // Keep the selected year even when its last moment was just deleted, so the
    // toolbar capsule never points at an option that no longer exists.
    if (year !== null) found.add(year);
    for (const season of seasons) {
      found.add(Number(season.startDate.slice(0, 4)));
      found.add(Number(season.endDate.slice(0, 4)));
    }
    for (const artifact of artifacts) {
      const at = artifactDateKey(artifact);
      found.add(Number(at.slice(0, 4)));
    }
    for (const note of annualNotes) {
      if (note.summary.trim()) found.add(note.year);
    }
    for (const entry of chronicleEntries) found.add(entryYear(entry));
    for (const snapshot of snapshots) found.add(Number(localDateFromStamp(snapshot.takenAt).slice(0, 4)));
    return [...found].filter((value) => Number.isFinite(value) && value > 1900).sort((a, b) => b - a);
  }, [seasons, artifacts, annualNotes, chronicleEntries, snapshots, year]);

  // Same shape as the season toolbar capsule: "all" is a real option, not an
  // empty placeholder, so the trigger never reads as muted.
  const yearOptions = useMemo(
    () => [
      { value: "all", label: t["growth.chronicle.all"] },
      ...years.map((value) => ({ value: String(value), label: String(value) })),
    ],
    [years, t],
  );

  // The all-years view is a badge wall with no curve, so the curve only ever
  // needs the selected year.
  const curve = useMemo(
    () => (year === null ? [] : yearCurve(snapshots, year)),
    [snapshots, year],
  );
  const latest = curve[curve.length - 1];
  const scored = curve.filter((point) => point.score !== null);
  const yearScore = scored[scored.length - 1]?.score ?? null;
  const firstScore = scored[0]?.score ?? null;
  const yearDelta =
    yearScore !== null && firstScore !== null ? yearScore - firstScore : null;

  const shownSeasons = useMemo(
    () => seasons.filter((season) => seasonInYear(season, year)),
    [seasons, year],
  );
  const selectedEntries = useMemo(
    () =>
      year === null
        ? []
        : chronicleEntries.filter((entry) => entry.month.startsWith(`${year}-`)),
    [chronicleEntries, year],
  );
  const selectedArtifacts = useMemo(
    () =>
      year === null
        ? []
        : artifacts.filter(
            (artifact) => artifactDateKey(artifact).slice(0, 4) === String(year),
          ),
    [artifacts, year],
  );
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  useEffect(() => setSelectedMonth(null), [year]);
  const months = useMemo(() => {
    const counts = new Map<string, number>();
    const add = (month: string) => counts.set(month, (counts.get(month) ?? 0) + 1);
    selectedEntries.forEach((entry) => add(entry.month));
    selectedArtifacts.forEach((artifact) => add(artifactDateKey(artifact).slice(0, 7)));
    return [...counts.keys()].sort().map((key) => ({
      key, label: monthLabel(key, lang, "short"), meta: String(counts.get(key)),
    }));
  }, [selectedEntries, selectedArtifacts, lang]);
  const month = months.some((item) => item.key === selectedMonth) ? selectedMonth : null;
  const selectedNote =
    year === null ? null : annualNotes.find((note) => note.year === year) ?? null;
  const radarFrozen = year !== null && year < new Date().getFullYear();
  const radarAxes = useMemo(() => {
    if (year === null) return [];
    const now = Date.now();
    const asOfYearEnd = capabilitiesAtYearEnd(capabilities, snapshots, year, now);
    return domainRadarAxes(
      domains,
      asOfYearEnd,
      now,
      radarFrozen ? { requireEvidence: false } : undefined,
    );
  }, [year, capabilities, snapshots, domains, radarFrozen]);
  const upgrades = useMemo(() => {
    if (year === null) return 0;
    let count = 0;
    const lastLevel = new Map<number, number>();
    for (const snapshot of snapshots) {
      const previousLevel = lastLevel.get(snapshot.capabilityId);
      if (
        previousLevel !== undefined &&
        snapshot.level > previousLevel &&
        localDateFromStamp(snapshot.takenAt).slice(0, 4) === String(year)
      ) {
        count += 1;
      }
      lastLevel.set(snapshot.capabilityId, snapshot.level);
    }
    return count;
  }, [year, snapshots]);
  const passed = useMemo(
    () =>
      year === null
        ? 0
        : challenges.filter(
            (challenge) =>
              challenge.status === "passed" &&
              challenge.resolvedOn?.startsWith(`${year}-`),
          ).length,
    [challenges, year],
  );
  const resolved = useMemo(
    () =>
      year === null
        ? 0
        : challenges.filter(
            (challenge) =>
              challenge.status !== "open" &&
              challenge.resolvedOn?.startsWith(`${year}-`),
          ).length,
    [challenges, year],
  );
  const tasksDone = useMemo(
    () =>
      year === null
        ? 0
        : tasks.completed.filter(
            (task) =>
              task.completedAt !== null &&
              localDateFromStamp(task.completedAt).startsWith(`${year}-`),
          ).length,
    [tasks.completed, year],
  );
  // Derive the visible status from the live vault state and the year the rows
  // belong to, so neither a just-locked vault nor a year switch can paint the
  // previous frame's summaries while the effect catches up.
  const diaryViewStatus: typeof diaryStatus =
    !diaryVaultPath || year === null || diaryDataKey !== `${diaryVaultPath}\0${year}`
      ? "unavailable"
      : diaryReady
        ? diaryStatus
        : diaryLocked
          ? (diaryStatus === "ready" ? "loading" : diaryStatus)
          : "unavailable";
  const diaryReadyForYear = diaryViewStatus === "ready" || diaryViewStatus === "locked";
  const diaryRows: (DiaryEntrySummary | DiaryActivityEntry)[] =
    diaryViewStatus === "ready"
      ? diaryEntries
      : diaryViewStatus === "locked"
        ? diaryActivity
        : [];
  // A locked vault with no activity index yet only knows which dates exist;
  // char counts stay unknown rather than showing a misleading zero.
  const diaryChars = diaryReadyForYear && diaryRows.every((entry) => entry.chars !== null)
    ? diaryRows.reduce((sum, entry) => sum + (entry.chars ?? 0), 0)
    : null;
  const yearStats: YearStats | null =
    year === null
      ? null
      : {
          score: yearScore,
          delta: yearDelta,
          upgrades,
          passed,
          resolved,
          capabilityCount: radarAxes.reduce((sum, axis) => sum + axis.count, 0),
          moments: selectedEntries.length,
          artifacts: selectedArtifacts.length,
          seasons: shownSeasons.length,
          tasksDone,
          diaryEntries: diaryReadyForYear ? diaryRows.length : null,
          diaryChars,
          diaryDays: diaryReadyForYear ? diaryRows.length : null,
        };

  const openAnnual = useCallback((targetYear: number) => {
    setAnnualYear(targetYear);
    setAnnualOpen(true);
  }, []);

  const openNewEntry = useCallback((targetYear: number) => {
    setEntryModal({ open: true, entry: null, year: targetYear });
  }, []);

  const openEditEntry = useCallback((entry: GrowthChronicleEntry) => {
    setEntryModal({ open: true, entry, year: entryYear(entry) });
  }, []);

  const openHeatmapEntry = (entry: DiaryEntrySummary) => {
    if (entry.date === dateKey(new Date())) {
      onOpenToday();
      return;
    }
    onOpenDiaryEntry(entry);
  };

  const confirmDeleteAnnual = async () => {
    if (!deletingAnnual) return;
    const target = deletingAnnual;
    try {
      await window.desktop.deleteGrowthAnnualNote(target.year);
      setDeletingAnnual(null);
      if (annualYear === target.year) setAnnualOpen(false);
      onChanged();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  };

  const confirmDeleteEntry = async () => {
    if (!deletingEntry) return;
    const target = deletingEntry;
    try {
      await window.desktop.deleteGrowthChronicleEntry(target.id);
      setDeletingEntry(null);
      onChanged();
    } catch {
      showToast(t["common.deleteFailed"], "error");
      throw new Error("delete failed");
    }
  };

  const editingNote = annualNotes.find((note) => note.year === annualYear) ?? null;

  const isBlank =
    timelineLoaded &&
    snapshots.length === 0 &&
    seasons.length === 0 &&
    artifacts.length === 0 &&
    annualNotes.every((note) => !note.summary.trim()) &&
    chronicleEntries.length === 0;

  const summaryMenu = selectedNote?.summary.trim()
    ? [
        {
          label: t["growth.chronicle.editSummary"],
          icon: <Pencil size={14} />,
          onClick: () => {
            if (year !== null) openAnnual(year);
          },
        },
        {
          label: t["menu.delete"],
          icon: <Trash2 size={14} />,
          danger: true,
          onClick: () => setDeletingAnnual(selectedNote),
        },
      ]
    : [];

  const toolbar = useMemo(() => {
    if (!timelineLoaded || isBlank) return {};
    return {
      tabs: (
        <SelectButton
          ariaLabel={`${t["growth.chronicle.year"]} · ${year === null ? t["growth.chronicle.all"] : year}`}
          variant="pill"
          className="w-28 shrink-0"
          value={year === null ? "all" : String(year)}
          options={yearOptions}
          onChange={(value) => setYear(value === "all" ? null : Number(value))}
        />
      ),
      actions: year !== null && (
        <Button
          variant="ghost"
          size="icon-sm"
          title={t["growth.chronicle.editSummary"]}
          aria-label={t["growth.chronicle.editSummary"]}
          onClick={() => openAnnual(year)}
        >
          <Pencil size={16} />
        </Button>
      ),
      trailing: year !== null && (
        <Button variant="primary" size="xs" onClick={() => openNewEntry(year)}>
          <NotebookText size={16} />
          {t["growth.chronicle.addEntry"]}
        </Button>
      ),
    };
  }, [t, year, yearOptions, isBlank, timelineLoaded, openNewEntry, openAnnual]);
  useToolbarContribution("growth:chronicle-actions", toolbar);

  if (!timelineLoaded) {
    if (timelineFailed) {
      return (
        <EmptyState
          size="module"
          fill
          icon={<NotebookText size={36} className="text-warning" />}
          title={t["growth.view.chronicle"]}
          description={t["growth.timelineFailed"]}
          cta={{ label: t["vault.retry"], onClick: retryTimeline }}
        />
      );
    }
    return (
      <div className="space-y-8 overflow-hidden px-[clamp(16px,3%,44px)] py-6" aria-busy>
        <Skeleton className="h-28 w-full" />
        <SkeletonRows count={4} />
        <div className="grid grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((key) => <Skeleton key={key} className="aspect-square max-h-48 w-full" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-[clamp(16px,3%,44px)] py-6 [scrollbar-gutter:stable]">
      <div ref={contentRef} className="mx-auto min-h-full max-w-screen-2xl">
        {timelineFailed && (
          <RetryNotice message={t["growth.timelineFailed"]} onRetry={retryTimeline} />
        )}
        {isBlank ? (
          <GrowthEmptyGuide
            center
            icon={<Sprout size={24} />}
            eyebrow={t["growth.guide.eyebrow"]}
            title={t["growth.guide.chronicleTitle"]}
            primary={{
              label: t["growth.chronicle.addFirstEntry"],
              onClick: () => {
                const targetYear = year ?? new Date().getFullYear();
                setYear(targetYear);
                openNewEntry(targetYear);
              },
            }}
          />
        ) : year === null ? (
          <SeasonBadgeWall
            seasons={seasons}
            allSeasons={seasons}
            emptyText={t["growth.chronicle.noSeasons"]}
            onOpenSeason={onOpenSeason}
          />
        ) : (
          <div className="space-y-8">
            <div
              className={`grid items-start gap-5 rounded-card px-5 pt-6 ${selectedNote?.summary.trim()
                ? mid ? "grid-cols-[auto_minmax(0,1fr)] gap-x-10 pb-6" : "pb-6"
                : "pb-9"}`}
              style={{ backgroundImage: "linear-gradient(115deg, var(--accent-muted), transparent 80%)" }}
            >
              <YearHero year={year} />
              {selectedNote?.summary.trim() && (
                <div
                  className="min-w-0"
                  onContextMenu={
                    summaryMenu.length > 0
                      ? (event) => onContextMenu(event, summaryMenu)
                      : undefined
                  }
                >
                  <GrowthSectionHeading title={t["growth.chronicle.yearSummary"]} />
                  <p className="whitespace-pre-wrap break-words text-body leading-relaxed text-secondary">
                    {selectedNote.summary}
                  </p>
                </div>
              )}
            </div>
            {yearStats && <YearStatsTable stats={yearStats} year={year} />}

            {/* Four quarter slots share the row with the radar when space permits. */}
            <div className={pairedSections}>
              <ChronicleSeasonRanks
                year={year}
                gridClassName={wide ? SEASON_TILES_ROW : SEASON_TILES_PAIR}
                seasons={shownSeasons}
                allSeasons={seasons}
                onOpenSeason={onOpenSeason}
              />
              <ChronicleRadar axes={radarAxes} frozen={radarFrozen} year={year} />
            </div>

            {(diaryViewStatus === "ready" ||
              (diaryViewStatus === "locked" && diaryActivity.length > 0)) && (
              <GrowthDiaryHeatmap
                year={year}
                entries={diaryViewStatus === "ready" ? diaryEntries : diaryActivity}
                onOpenEntry={diaryViewStatus === "ready" ? openHeatmapEntry : undefined}
                locked={diaryViewStatus !== "ready"}
              />
            )}

            <ChronicleCurve
              selectedMonth={month}
              title={t["growth.chronicle.yearCurve"].replace("{year}", String(year))}
              points={curve}
              seasons={seasons}
              score={yearScore}
              delta={yearDelta}
              count={latest?.count ?? 0}
            />

            {months.length > 0 && (
              <div style={{ maxWidth: `${(months.length + 1) * 6}rem` }}>
                <ChipTabs
                  items={months}
                  value={month}
                  onChange={setSelectedMonth}
                  allLabel={t["growth.chronicle.all"]}
                  ariaLabel={t["growth.chronicle.entryMonth"]}
                  collapse
                />
              </div>
            )}
            <div className={pairedSections}>
              <ChronicleEventsCard
                filtered={!!month}
                entries={month ? selectedEntries.filter((entry) => entry.month === month) : selectedEntries}
                onAddEntry={() => openNewEntry(year)}
                onEditEntry={openEditEntry}
                onDeleteEntry={setDeletingEntry}
              />
              <ChronicleWorksCard
                filtered={!!month}
                artifacts={month ? selectedArtifacts.filter((item) => artifactDateKey(item).startsWith(month)) : selectedArtifacts}
                onOpenArtifact={onOpenArtifact}
                onDeleteArtifact={onDeleteArtifact}
              />
            </div>
          </div>
        )}
      </div>

      <GrowthAnnualModal
        open={annualOpen}
        note={editingNote}
        year={annualYear}
        onClose={() => setAnnualOpen(false)}
        onSaved={onChanged}
      />

      <GrowthChronicleEntryModal
        open={entryModal.open}
        entry={entryModal.entry}
        year={entryModal.year}
        defaultMonth={month?.slice(5)}
        onClose={() => setEntryModal((current) => ({ ...current, open: false }))}
        onSaved={onChanged}
      />

      <ConfirmDialog
        open={deletingAnnual !== null}
        message={t["growth.deleteAnnualConfirm"]}
        onConfirm={confirmDeleteAnnual}
        onClose={() => setDeletingAnnual(null)}
      />

      <ConfirmDialog
        open={deletingEntry !== null}
        message={t["growth.chronicle.deleteEntryConfirm"]}
        onConfirm={confirmDeleteEntry}
        onClose={() => setDeletingEntry(null)}
      />
    </div>
  );
}
