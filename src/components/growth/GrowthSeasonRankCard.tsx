import { useState } from "react";
import { Trophy } from "lucide-react";
import Button from "../Button";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { seasonQuarterName, seasonQuarterOf, seasonQuarterYear } from "../../shared/seasonQuarter";
import { seasonRankColor } from "../../lib/colors";
import { seasonEnded, splitSeasonTitle } from "../../lib/growth";
import { daysUntil, shortDateRange } from "../../lib/dates";
import type { GrowthSeason } from "../../shared/models";
import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal, seasonPrestige } from "../../shared/seasonRank";
import { seasonTitleStyle } from "../../lib/displayTitle";
import DiamondRule, { ChapterMark } from "../DiamondRule";
import DisplayTitle from "../DisplayTitle";
import GrowthRankBadge from "../GrowthRankBadge";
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
  const settled = seasonEnded(season);
  const testing = import.meta.env.DEV && !settled && preview !== null && preview !== total;
  const points = testing ? preview : total;
  const index = seasonRankDisplayIndex(testing ? null : rank, points);
  const palette = seasonRankColor(index);
  const remaining = daysUntil(season.endDate);
  const status = settled ? t["growth.seasonClosed"] + (season.closedAt ? "" : ` · ${t["growth.pendingScore"]}`)
    : remaining === null ? null : t["growth.seasonRemaining"].replace("{days}", String(remaining));
  const { code, name } = splitSeasonTitle(season.title, ordinal);
  const quarter = seasonQuarterName(seasonQuarterYear(season.startDate), seasonQuarterOf(season.startDate));
  const period = name === quarter ? shortDateRange(season.startDate, season.endDate).range : quarter;
  const prestige = seasonPrestige(points);
  const tier = t[`growth.rank.${SEASON_RANKS[index].key}`];
  // Give the scale its own full row before the badge can crowd its labels.
  const wide = width >= 800;
  const centered = width < 460;
  const layout = !rank || centered ? "grid-cols-1"
    : wide ? "grid-cols-[clamp(168px,18%,208px)_minmax(0,1fr)] gap-x-8"
    : "grid-cols-[144px_minmax(0,1fr)] gap-x-6";

  return (
    <section ref={cardRef}>
      <header className={`grid items-center gap-y-4 ${layout}`}>
        {rank && (
          <div
            className={`flex w-full min-w-0 flex-col items-center justify-self-center ${wide ? "row-span-2" : "max-w-36"}`}
            style={{ color: palette.name }}
          >
            <div
              data-season-badge
              role="button"
              tabIndex={0}
              aria-label={`${tier} · ${t["growth.rankGuide.open"]}`}
              data-tooltip={t["growth.rankGuide.open"]}
              onClick={() => setGuideOpen(true)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                setGuideOpen(true);
              }}
              className={`w-full cursor-pointer rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60 ${centered ? "max-w-28" : ""}`}
              style={{ backgroundImage: `radial-gradient(closest-side, ${palette.bg}, transparent)` }}
            >
              <GrowthRankBadge
                seasonId={season.id}
                settled={settled}
                stars={prestige.star}
                index={index}
                className="w-full !animate-none motion-safe:transition-transform motion-safe:duration-slow motion-safe:ease-out motion-safe:hover:scale-[1.02]"
              />
            </div>
            <div className="mt-2 flex w-full items-center justify-center gap-2">
              <DiamondRule inheritColor />
              <DisplayTitle as="span" tier="s" glowColor={palette.tint} className="tracking-wide">
                {tier}
              </DisplayTitle>
              <DiamondRule inheritColor mirror />
            </div>
            <GrowthSeasonStars star={prestige.star} color={palette.name} size={13} className="mt-1.5" />
          </div>
        )}

        <div className={`flex min-w-0 gap-x-6 gap-y-2 ${
          centered ? "flex-col items-center text-center" : wide ? "items-end justify-between" : "flex-col"
        }`}>
          <div className="min-w-0 max-w-full space-y-2">
            <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${centered ? "justify-center" : ""}`}>
              <span className="inline-flex max-w-full items-center gap-2.5 break-words text-control font-semibold tracking-wide text-tertiary tabular-nums"
                style={seasonTitleStyle}>
                {name !== code && (
                  <>
                    <span className="min-w-0 text-body tracking-widest text-secondary">{code}</span>
                    <ChapterMark />
                  </>
                )}
                {period}
              </span>
              {import.meta.env.DEV && !settled && rank && (
                <span className="flex flex-wrap items-center gap-1 text-caption text-muted">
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
            </div>
            <DisplayTitle
              as="h2"
              tier={width < 320 ? "s" : "l"}
              glowColor={rank ? palette.tint : "var(--accent-muted)"}
              className="break-words tracking-wide text-primary"
            >
              {name}
            </DisplayTitle>
          </div>

          <div className={`flex flex-wrap gap-x-4 gap-y-1 text-control tabular-nums text-tertiary ${
            centered ? "justify-center" : wide ? "shrink-0 flex-col items-end" : ""
          }`}>
            {status && <span>{status}</span>}
            {!rank ? (
              <span className="inline-flex items-center gap-2"><Trophy size={14} />{t["growth.rank.noRecord"]}</span>
            ) : !settled && (
              <span className="text-secondary"><GrowthRankStatus points={points} /></span>
            )}
          </div>
        </div>
        {rank && (
          <div className={wide ? "min-w-0" : "col-span-full min-w-0"}>
            <GrowthRankProgress key={season.id} points={points} current={index} settled={settled} />
          </div>
        )}
      </header>
      <GrowthRankGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </section>
  );
}
