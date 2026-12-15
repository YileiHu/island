import { Trophy } from "lucide-react";
import ItemRow from "../ItemRow";
import { useT } from "../../i18n";
import { daysUntil, shortDateRange } from "../../lib/dates";
import type { GrowthSeason } from "../../shared/models";
import { seasonPrestige, seasonRankDisplayIndex, seasonRankTotal } from "../../shared/seasonRank";
import { seasonRankColor } from "../../lib/colors";
import { seasonTitleStyle } from "../../lib/displayTitle";
import GrowthRankBadge from "./GrowthRankBadge";
import GrowthRankProgress, { GrowthRankStatus } from "./GrowthRankProgress";

/**
 * Compact season rank row for the Today rail. Shows the mini badge, the
 * season's dates / days left, the current score and the distance to the next
 * tier; the whole row opens the season page.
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
      <ItemRow
        className="min-h-12 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
        aria-label={t["growth.diary.seasonNoActive"]}
        onPrimaryClick={onOpen}
        leading={
          <span className="flex w-14 shrink-0 justify-center text-muted">
            <Trophy size={22} />
          </span>
        }
        title={<span className="text-muted">{t["growth.diary.seasonNoActive"]}</span>}
      />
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
  const prestige = seasonPrestige(points);

  return (
    <ItemRow
      className="min-h-20 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
      aria-label={`${t["growth.diary.seasonOpen"]} · ${season.title}`}
      onPrimaryClick={onOpen}
      leading={
        rank ? (
          <GrowthRankBadge seasonId={season.id} settled={settled} stars={prestige.star} index={index} className="w-14 shrink-0" />
        ) : (
          <span className="flex w-14 shrink-0 justify-center text-muted">
            <Trophy size={22} />
          </span>
        )
      }
      title={
        <span className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-section font-semibold text-primary" style={seasonTitleStyle} title={season.title}>
            {season.title}
          </span>
          <span className="flex flex-wrap items-baseline gap-x-2 text-caption">
            <span className="whitespace-nowrap tabular-nums">{dates.range}</span>
            <span className="text-muted">{state}</span>
          </span>
          {!settled && rank && (
            <GrowthRankProgress key={season.id} points={points} current={index} compact />
          )}
          {rank ? (
            <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-caption tabular-nums text-tertiary">
              <span className="font-semibold tabular-nums" style={{ ...seasonTitleStyle, color: seasonRankColor(index).name }}>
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
            <span className="text-caption text-tertiary">{t["growth.rank.noRecord"]}</span>
          )}
        </span>
      }
    />
  );
}
