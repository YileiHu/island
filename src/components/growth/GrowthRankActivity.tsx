import { seasonEnded } from "../../lib/growth";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsUp, X } from "lucide-react";
import { useT } from "../../i18n";
import { seasonRankColor } from "../../lib/colors";
import { seasonTitleStyle } from "../../lib/displayTitle";
import { useToast } from "../../lib/toast";
import type { GrowthSeason, GrowthSeasonRank, RankActivityPage, RankSource } from "../../shared/models";
import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal } from "../../shared/seasonRank";
import Button from "../Button";
import ChipTabs from "../ChipTabs";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import { SkeletonRows } from "../Skeleton";
import { GrowthTimelineLabel, GrowthTimelineNode } from "./GrowthDetailLayout";
import GrowthGradeMark, { quietGrade } from "./GrowthGradeMark";
import GrowthSeasonTimeline from "./GrowthSeasonTimeline";
import GrowthSectionHeading from "./GrowthSectionHeading";

const labels = {
  challenge: "growth.rank.sourceChallenges",
  review: "growth.activity.review",
  diary: "growth.rank.sourceDiary",
  task: "growth.rank.sourceTasks",
} as const;
const sources = Object.keys(labels) as RankSource[];

export default function GrowthRankActivity({ season, rank, onClose }: {
  season: GrowthSeason;
  rank: GrowthSeasonRank;
  onClose: () => void;
}) {
  const { id: seasonId, startDate, endDate } = season;
  const { t, lang } = useT();
  const showToast = useToast();
  const [source, setSource] = useState<RankSource | null>(null);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<RankActivityPage>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(true);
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

  useEffect(() => {
    if (scroll.current && nextTop.current !== null) {
      scroll.current.scrollTop = nextTop.current;
      nextTop.current = null;
    }
  }, [result]);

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
      <GrowthSectionHeading title={title}>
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
      <ChipTabs<RankSource>
        collapse ariaLabel={title} allLabel={t["growth.activity.allPoints"].replace("{points}", String(total))} value={activeSource}
        items={sources.map(key => ({ key, label: t[labels[key]], meta: String(rank[`${key}Points`]) }))}
        onChange={key => {
          nextTop.current = 0;
          setSource(key);
          setTrail([]);
          setPage(0);
        }}
      />
      {result?.partial && <p className="mt-2 text-caption text-tertiary">{t["growth.activity.partial"]}</p>}
      <div ref={scroll} aria-busy={busy} className="mt-4 max-h-[min(52vh,520px)] overflow-y-auto [scrollbar-gutter:stable]">
        {failed ? (
          <Button variant="ghost" size="xs" onClick={() => setAttempt(attempt + 1)}>{t["growth.activity.retry"]}</Button>
        ) : !result ? <SkeletonRows count={3} /> : !result.days.length ? (
          <EmptyState size="card" text={t["growth.activity.empty"]} />
        ) : (
          <ol className="pl-2" inert={busy}>
            {result.days.map((day, index) => (
              <li key={day.day}>
                <GrowthTimelineNode index={index} count={result.days.length} dotColor={palette.name}>
                  <div className="flex h-8 items-center justify-between gap-3 px-2 text-control font-semibold tabular-nums">
                    <GrowthTimelineLabel>
                      <time dateTime={day.day} data-tooltip={day.day}>{day.day.slice(5).replace("-", ".")}</time>
                    </GrowthTimelineLabel>
                    <span className="text-body" style={{ ...seasonTitleStyle, color: palette.name }}>+{day.points}</span>
                  </div>
                  {day.promotions.map(tier => (
                    <div key={tier} className="flex items-center gap-2 px-2 py-1 text-control font-medium"
                      style={{ color: seasonRankColor(SEASON_RANKS.findIndex(r => r.key === tier)).name }}>
                      <ChevronsUp size={15} />
                      {t["growth.activity.promotion"].replace("{rank}", t[`growth.rank.${tier}`])}
                    </div>
                  ))}
                  {day.rows.map((row, i) => {
                    const group = row.source === "task" && row.count > 1;
                    const text = group ? t["growth.activity.tasks"].replace("{count}", String(row.count))
                      : row.source === "diary" ? t["growth.activity.diary"] : row.title;
                    return (
                      <ItemRow key={i}
                        leading={
                          <span className={`shrink-0 text-caption text-tertiary ${lang === "zh" ? "w-7" : "w-16"}`}>
                            {t[labels[row.source]]}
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
                        trailing={<span className="shrink-0 text-caption tabular-nums text-tertiary">+{row.points}</span>}
                        onPrimaryClick={group ? () => open(day.day, true) : undefined}
                      />
                    );
                  })}
                  {!view && day.size > day.rows.length && (
                    <Button variant="ghost" size="xs" onClick={() => open(day.day, false)}>
                      {t["growth.activity.day"]}<ChevronRight size={14} />
                    </Button>
                  )}
                </GrowthTimelineNode>
              </li>
            ))}
          </ol>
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
    </>
  );
}
