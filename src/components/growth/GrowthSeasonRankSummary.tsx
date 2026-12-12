import { Trophy } from "lucide-react";
import ItemRow from "../ItemRow";
import SectionCard from "../SectionCard";
import { useT } from "../../i18n";
import { daysUntil, shortDateRange } from "../../lib/dates";
import type { GrowthSeason } from "../../shared/models";
import { seasonPrestige, PRESTIGE_STAR_STEP, seasonRankDisplayIndex, seasonRankTotal } from "../../shared/seasonRank";
import GrowthRankBadge from "./GrowthRankBadge";
import GrowthRankProgress, { GrowthRankStatus } from "./GrowthRankProgress";

/**
 * Compact season rank card for the Today rail. Shows the mini badge, the
 * season's dates / days left, the current score and the distance to the next
 * tier; the whole card opens the season page.
 */
export default function GrowthSeasonRankSummary({
  season,
  onOpen,
  showNext = false,
}: {
  season: GrowthSeason | null;
  onOpen: () => void;
  showNext?: boolean;
}) {
  const { t } = useT();
  if (!season) {
    return (
      <SectionCard title={t["growth.diary.seasonNoActive"]} showHeader={false} bodyClassName="p-1">
        <ItemRow
          className="min-h-16 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
          aria-label={t["growth.diary.seasonNoActive"]}
          onPrimaryClick={onOpen}
          leading={
            <span className="flex w-20 shrink-0 justify-center text-muted">
              <Trophy size={28} />
            </span>
          }
          title={<span className="text-muted">{t["growth.diary.seasonNoActive"]}</span>}
        />
      </SectionCard>
    );
  }

  const rank = season.rank;
  const points = rank ? seasonRankTotal(rank) : 0;
  const index = seasonRankDisplayIndex(rank, points);
  const settled = season.closedAt !== null;
  const days = daysUntil(season.endDate) ?? 0;
  const state = settled
    ? t["growth.seasonClosed"]
    : days < 0
      ? t["growth.seasonExpired"]
      : t["growth.seasonRemaining"].replace("{days}", String(days));
  const dates = shortDateRange(season.startDate, season.endDate);
  // Same prestige switch as the hero: the compact bar tracks the next star
  // instead of sitting full once the last rank is reached.
  const prestige = seasonPrestige(points);

  return (
    <SectionCard title={season.title} showHeader={false} bodyClassName="p-1">
      <ItemRow
        className="min-h-20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
        aria-label={`${t["growth.diary.seasonOpen"]} · ${season.title}`}
        onPrimaryClick={onOpen}
        leading={
          rank ? (
            <GrowthRankBadge index={index} className="w-20 shrink-0" />
          ) : (
            <span className="flex w-20 shrink-0 justify-center text-muted">
              <Trophy size={28} />
            </span>
          )
        }
        title={
          <span className="flex min-w-0 flex-col gap-1">
            <span className="truncate font-semibold text-primary" title={season.title}>
              {season.title}
            </span>
            <span className="flex flex-wrap items-baseline gap-x-2 text-caption">
              <span className="whitespace-nowrap tabular-nums">{dates.range}</span>
              <span className="text-muted">{state}</span>
            </span>
            {!settled && rank && (
              <span className="mt-1 block">
                <GrowthRankProgress
                  points={points}
                  current={index}
                  compact
                  lane={
                    prestige.star > 0
                      ? { value: prestige.into, max: PRESTIGE_STAR_STEP }
                      : undefined
                  }
                />
              </span>
            )}
            {rank ? (
              <span className="flex flex-wrap items-baseline gap-x-1.5 text-meta text-muted">
                <span className="tabular-nums text-secondary">
                  {t["growth.rank.points"].replace("{points}", String(points))}
                </span>
                {showNext && !settled && (
                  <>
                    <span aria-hidden>·</span>
                    <GrowthRankStatus points={points} />
                  </>
                )}
              </span>
            ) : (
              <span className="text-meta text-muted">{t["growth.rank.noRecord"]}</span>
            )}
          </span>
        }
      />
    </SectionCard>
  );
}
