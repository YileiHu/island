import { seasonEnded } from "../../lib/growth";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsUp, Flag, LayoutGrid, ListChecks, Mountain, NotebookPen, X } from "lucide-react";
import { useT } from "../../i18n";
import { seasonRankColor } from "../../lib/colors";
import { seasonTitleStyle } from "../../lib/displayTitle";
import { useToast } from "../../lib/toast";
import type { GrowthSeason, GrowthSeasonRank, RankActivityPage, RankSource } from "../../shared/models";
import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal } from "../../shared/seasonRank";
import Button from "../Button";
import NavItem from "../NavItem";
import { SidebarNavigation } from "../Sidebar";
import SelectButton from "../SelectButton";
import { useDelayedLoading } from "../../lib/useTidePhase";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import { SkeletonRows } from "../Skeleton";
import { GrowthTimelineLabel, GrowthTimelineNode } from "./GrowthDetailLayout";
import GrowthGradeMark, { quietGrade } from "./GrowthGradeMark";
import GrowthSeasonTimeline from "./GrowthSeasonTimeline";
import GrowthSectionHeading from "./GrowthSectionHeading";

const sourceInfo = {
  challenge: { label: "growth.rank.sourceChallenges", Icon: Flag },
  review: { label: "growth.activity.review", Icon: Mountain },
  diary: { label: "growth.rank.sourceDiary", Icon: NotebookPen },
  task: { label: "growth.rank.sourceTasks", Icon: ListChecks },
} as const;
const sources = Object.keys(sourceInfo) as RankSource[];

export default function GrowthRankActivity({ season, rank, compact, onClose }: {
  season: GrowthSeason;
  rank: GrowthSeasonRank;
  compact: boolean;
  onClose: () => void;
}) {
  const { id: seasonId, startDate, endDate } = season;
  const { t } = useT();
  const showToast = useToast();
  const [source, setSource] = useState<RankSource | null>(null);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<RankActivityPage>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(true);
  const showSkeleton = useDelayedLoading(busy && !result);
  const scroll = useRef<HTMLDivElement>(null);
  // Preserve the parent page and scroll position when drilling into a busy day.
  type View = { day: string; tasks: boolean; page: number; parentTop: number };
  const [trail, setTrail] = useState<View[]>([]);
  const view = trail[trail.length - 1];
  const detailDay = view?.day;
  const activeSource = view?.tasks ? "task" : source;
  const current = view?.page ?? page;
  const total = seasonRankTotal(rank);
  const palette = seasonRankColor(seasonRankDisplayIndex(rank, total));
  const nextTop = useRef<number | null>(null);
  const title = t["growth.activity.title"];
  const failure = t["growth.loadFailed"];

  useEffect(() => {
    let stale = false;
    setBusy(true);
    setFailed(false);
    window.desktop.getRankActivity({ seasonId, source: activeSource, page: current, detailDay })
      .then(data => {
        if (stale) return;
        setResult(data);
        setBusy(false);
      }).catch(() => {
        if (stale) return;
        setBusy(false);
        setFailed(true);
        showToast(failure, "error");
      });
    return () => { stale = true; };
  }, [seasonId, activeSource, current, detailDay, total, attempt, showToast, failure]);

  useLayoutEffect(() => {
    if (scroll.current && nextTop.current !== null) {
      scroll.current.scrollTop = nextTop.current;
      nextTop.current = null;
    }
  }, [result]);

  const filters = [
    { key: null, label: t["growth.activity.all"], points: total, Icon: LayoutGrid },
    ...sources.map(key => ({
      key, label: t[sourceInfo[key].label], points: rank[`${key}Points`], Icon: sourceInfo[key].Icon,
    })),
  ];
  const selectSource = (key: RankSource | null) => {
    if (!view && key === source) {
      if (key === null) return;
      key = null;
    }
    nextTop.current = 0;
    setSource(key);
    setTrail([]);
    setPage(0);
  };
  const open = (day: string, tasks: boolean) => {
    nextTop.current = 0;
    setTrail([...trail, { day, tasks, page: 0, parentTop: scroll.current?.scrollTop ?? 0 }]);
  };
  const move = (delta: number) => {
    nextTop.current = 0;
    if (view) setTrail([...trail.slice(0, -1), { ...view, page: current + delta }]);
    else setPage(current + delta);
  };
  return (
    <>
      <GrowthSectionHeading title={title} count={t["growth.rank.points"].replace("{points}", String(total))}>
        {view && (
          <Button variant="ghost" size="xs" onClick={() => {
            nextTop.current = view.parentTop;
            setTrail(trail.slice(0, -1));
          }}>
            <ChevronLeft size={14} />{t["growth.activity.back"]}
          </Button>
        )}
        <Button variant="ghost" size="icon-xs" title={t["common.close"]} onClick={onClose}>
          <X size={15} />
        </Button>
      </GrowthSectionHeading>
      <GrowthSeasonTimeline
        startDate={startDate}
        endDate={endDate}
        settled={seasonEnded(season)}
        events={result?.timeline ?? []}
        progressColor={palette.name}
      />
      <div className={compact ? "grid min-w-0 gap-3" : "grid grid-cols-[minmax(12rem,28%)_minmax(0,1fr)] gap-7"}>
        {compact ? (
          <SelectButton variant="pill" keyboard className="w-full" ariaLabel={t["growth.activity.sources"]}
            value={activeSource ?? "all"}
            options={filters.map(({ key, label, points, Icon }) => ({
              value: key ?? "all", label: `${label} · ${points}`, icon: <Icon size={14} />,
            }))}
            onChange={value => selectSource(sources.find(key => key === value) ?? null)}
          />
        ) : (
          <nav aria-label={t["growth.activity.sources"]} className="min-w-0">
            <SidebarNavigation className="grid gap-1">
              {filters.map(({ key, label, points, Icon }) => (
                <NavItem key={key ?? "all"} active={activeSource === key} label={label}
                  leading={<Icon size={15} />} onClick={() => selectSource(key)}
                  trailing={<span className="text-control font-semibold" style={{ color: activeSource === key ? palette.name : undefined }}>
                    {points}
                  </span>}
                  footer={key && (
                    <span aria-hidden className="ml-6 mt-1 block h-1 overflow-hidden rounded-pill bg-[var(--stroke-subtle)]">
                      <span className="block h-full rounded-pill" style={{
                        width: `${total ? points / total * 100 : 0}%`,
                        backgroundColor: palette.name, opacity: activeSource === null || activeSource === key ? 1 : 0.45,
                      }} />
                    </span>
                  )}
                />
              ))}
            </SidebarNavigation>
          </nav>
        )}
        <div className="flex h-[clamp(15rem,34vh,22rem)] min-w-0 flex-col">
          {result?.partial && <p className="mb-2 text-caption text-tertiary">{t["growth.activity.partial"]}</p>}
          <div ref={scroll} aria-busy={busy} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
            {failed ? (
              <Button variant="ghost" size="xs" onClick={() => setAttempt(attempt + 1)}>{t["growth.activity.retry"]}</Button>
            ) : !result ? (showSkeleton && <SkeletonRows count={3} />) : !result.days.length ? (
              <div className="grid h-full place-items-center"><EmptyState size="card" text={t["growth.activity.empty"]} /></div>
            ) : (
              <ActivityDays days={result.days} detail={!!view} busy={busy} color={palette.name} open={open} />
            )}
          </div>
          {!failed && result && result.pages > 1 && (
            <div className="mt-2 flex flex-wrap items-center justify-between text-caption tabular-nums text-tertiary">
              <Button variant="ghost" size="xs" disabled={busy || current === 0} onClick={() => move(-1)}>
                <ChevronLeft size={14} />{t["growth.activity.newer"]}
              </Button>
              <span>{current + 1} / {result.pages}</span>
              <Button variant="ghost" size="xs" disabled={busy || current + 1 >= result.pages} onClick={() => move(1)}>
                {t["growth.activity.older"]}<ChevronRight size={14} />
              </Button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function ActivityDays({ days, detail, busy, color, open }: {
  days: RankActivityPage["days"];
  detail: boolean;
  busy: boolean;
  color: string;
  open: (day: string, tasks: boolean) => void;
}) {
  const { t, lang } = useT();
  return (
    <ol className="pl-2" inert={busy}>
      {days.map((day, index) => (
        <li key={day.day}>
          <GrowthTimelineNode index={index} count={days.length} dotColor={color}>
            <div className="flex h-8 items-center justify-between gap-3 px-2 text-control font-semibold tabular-nums">
              <GrowthTimelineLabel>
                <time dateTime={day.day} data-tooltip={day.day}>{day.day.slice(5).replace("-", ".")}</time>
              </GrowthTimelineLabel>
              <span className="text-body" style={{ ...seasonTitleStyle, color }}>+{day.points}</span>
            </div>
            {day.promotions.map(tier => (
              <div key={tier} className="flex items-center gap-2 px-2 py-1 text-control font-medium"
                style={{ color: seasonRankColor(SEASON_RANKS.findIndex(r => r.key === tier)).name }}>
                <ChevronsUp size={15} />
                {t["growth.activity.promotion"].replace("{rank}", t[`growth.rank.${tier}`])}
              </div>
            ))}
            {day.rows.map((row, i) => {
              const { Icon, label } = sourceInfo[row.source];
              const group = row.source === "task" && row.count > 1;
              const text = group ? t["growth.activity.tasks"].replace("{count}", String(row.count))
                : row.source === "diary" ? t["growth.activity.diary"] : row.title;
              return (
                <ItemRow key={`${row.source}-${i}`}
                  leading={
                    <span className={`inline-flex shrink-0 items-center gap-1.5 text-caption text-tertiary ${lang === "zh" ? "w-12" : "w-24"}`}>
                      <Icon size={13} aria-hidden />{t[label]}
                    </span>
                  }
                  title={<span className="flex min-w-0 items-center gap-1.5 text-control text-secondary">
                    <span className="truncate">{text}</span>
                    {group && <ChevronRight className="shrink-0" size={13} />}
                    {row.previous && row.level && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-caption text-tertiary">
                        <GrowthGradeMark level={row.previous} className={quietGrade} />
                        →
                        <GrowthGradeMark level={row.level} className={quietGrade} />
                      </span>
                    )}
                  </span>}
                  tooltip={text}
                  trailing={<span className="shrink-0 text-control font-medium tabular-nums text-secondary">+{row.points}</span>}
                  onPrimaryClick={group ? () => open(day.day, true) : undefined}
                />
              );
            })}
            {!detail && day.size > day.rows.length && (
              <Button variant="ghost" size="xs" onClick={() => open(day.day, false)}>
                {t["growth.activity.day"]}<ChevronRight size={14} />
              </Button>
            )}
          </GrowthTimelineNode>
        </li>
      ))}
    </ol>
  );
}
