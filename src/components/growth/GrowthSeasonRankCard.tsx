import { useState } from "react";
import { Trophy } from "lucide-react";
import Button from "../Button";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { seasonQuarterName, seasonQuarterOf, seasonQuarterYear } from "../../shared/seasonQuarter";
import { seasonRankColor } from "../../lib/colors";
import { splitSeasonTitle } from "../../lib/growth";
import { daysUntil } from "../../lib/dates";
import type { GrowthSeason } from "../../shared/models";
import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal, seasonPrestige } from "../../shared/seasonRank";
import { seasonTitleStyle } from "./displayTitle";
import { ChapterMark } from "./GrowthSectionHeading";
import GrowthRankBadge from "./GrowthRankBadge";
import GrowthRankGuideModal from "./GrowthRankGuideModal";
import GrowthRankProgress, { GrowthRankStatus } from "./GrowthRankProgress";
import GrowthSeasonStars from "./GrowthSeasonStars";

/**
 * Season hero. Intentionally not wrapped in SectionCard: it sits directly on
 * the page surface so the badge reads as the focal point above the challenge
 * cards.
 */
export default function GrowthSeasonRankCard({
  season,
  ordinal,
}: {
  season: GrowthSeason;
  ordinal: number;
}) {
  const { t } = useT();
  const [cardRef, { width }] = useElementSize<HTMLElement>();
  const [guideOpen, setGuideOpen] = useState(false);
  const rank = season.rank;
  const [preview, setPreview] = useState<number | null>(null);
  const total = rank ? seasonRankTotal(rank) : 0;
  const testing = import.meta.env.DEV && preview !== null && preview !== total;
  const points = testing ? preview : total;
  const index = seasonRankDisplayIndex(testing ? null : rank, points);
  const palette = seasonRankColor(index);
  const settled = season.closedAt !== null;
  const remaining = daysUntil(season.endDate);
  const expired = remaining !== null && remaining < 0;
  const status = settled ? t["growth.seasonClosed"]
    : expired ? t["growth.seasonExpired"]
    : remaining === null ? null : t["growth.seasonRemaining"].replace("{days}", String(remaining));
  const wide = width >= 720;
  const stacked = width < 540;
  const { code, name } = splitSeasonTitle(season.title, ordinal);
  const quarter = seasonQuarterName(seasonQuarterYear(season.startDate), seasonQuarterOf(season.startDate));
  const prestige = seasonPrestige(points);

  return (
    <section ref={cardRef}>
      <div
        className={`flex rounded-card ${rank ? "gap-8 px-[clamp(12px,3%,36px)] py-4" : ""} ${wide && rank ? "items-center" : "flex-col items-center"}`}>
        {rank && (
          <div className={`flex shrink-0 flex-col items-center gap-2 ${wide ? "w-[clamp(184px,26%,244px)]" : "w-[clamp(144px,30%,184px)]"}`}>
            <div
              role="button"
              tabIndex={0}
              aria-label={`${t[`growth.rank.${SEASON_RANKS[index].key}`]} · ${t["growth.rankGuide.open"]}`}
              title={t["growth.rankGuide.open"]}
              onClick={() => setGuideOpen(true)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                setGuideOpen(true);
              }}
              className="relative w-full cursor-pointer rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60"
            >
              <GrowthRankBadge
                seasonId={season.id}
                settled={settled}
                stars={prestige.star}
                index={index}
                className="relative w-full [filter:drop-shadow(0_0_8px_rgb(var(--c-overlay)/0.36))] motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:hover:scale-[1.02]"
              />
            </div>
          </div>
        )}
        <div className="w-full min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-2.5 whitespace-nowrap tabular-nums" style={seasonTitleStyle}>
              <span className="text-section font-bold tracking-widest text-primary" style={{ color: rank ? palette.name : undefined }}>
                {code}
              </span>
              <ChapterMark />
              <span className="text-control font-semibold tracking-wide text-secondary">{quarter}</span>
            </span>
            {import.meta.env.DEV && rank && (
              <span className="flex items-center gap-1 text-caption text-muted">
                {t["growth.rank.preview"]}
                {[-10, 10].map(delta => (
                  <Button key={delta} variant="secondary" size="xs"
                    disabled={delta < 0 && points === 0}
                    onClick={() => setPreview(Math.max(0, points + delta))}>
                    {delta > 0 ? "+" : ""}{delta}
                  </Button>
                ))}
              </span>
            )}
            <span className="ml-auto whitespace-nowrap text-control tabular-nums text-secondary">
              {status}
            </span>
          </div>

          <div className={`mt-3 flex ${stacked ? "flex-col gap-3" : "items-center justify-between gap-6"}`}>
            <h3
              style={seasonTitleStyle}
              className={`min-w-0 break-words font-semibold leading-tight tracking-[0.05em] text-primary ${
                width >= 1040 && name.length <= 8 ? "text-[56px]" : "text-[32px]"
              }`}
            >
              {name}
            </h3>
            {rank ? (
              <div className={`flex gap-y-1 ${stacked
                ? "flex-wrap items-baseline justify-between gap-x-4"
                : "max-w-[46%] shrink-0 flex-col items-end text-right"}`}>
                <span className={`inline-flex flex-wrap items-center gap-2 ${stacked ? "" : "justify-end"}`}>
                  <span className={`font-bold tracking-[0.08em] ${width >= 1040 ? "text-3xl" : "text-xl"}`}
                    style={{ ...seasonTitleStyle, color: palette.name }}>
                    {t[`growth.rank.${SEASON_RANKS[index].key}`]}
                  </span>
                  <GrowthSeasonStars star={prestige.star} color={palette.name} />
                </span>
                {!settled && !expired && (
                  <span className="text-control tabular-nums text-secondary">
                    <GrowthRankStatus points={points} />
                  </span>
                )}
              </div>
            ) : (
              <p className="flex shrink-0 items-center gap-2 text-body text-muted">
                <Trophy size={16} />
                {t["growth.rank.noRecord"]}
              </p>
            )}
          </div>
          {rank && (
            <div className="mt-5">
              <GrowthRankProgress key={season.id} points={points} current={index} settled={settled} />
            </div>
          )}
        </div>
      </div>
      <GrowthRankGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </section>
  );
}
