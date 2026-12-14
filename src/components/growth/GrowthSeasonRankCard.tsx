import { useState } from "react";
import { Trophy } from "lucide-react";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { seasonQuarterName, seasonQuarterOf, seasonQuarterYear } from "../../shared/seasonQuarter";
import { seasonRankColor } from "../../lib/colors";
import { splitSeasonTitle } from "../../lib/growth";
import type { GrowthSeason, GrowthSeasonRank } from "../../shared/models";
import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal, seasonPrestige } from "../../shared/seasonRank";
import { SeasonCodeBadge } from "./GrowthBadges";
import { DISPLAY_TITLE_FONT_FAMILY } from "./displayTitle";
import GrowthDisplayTitle from "./GrowthDisplayTitle";
import GrowthRankBadge from "./GrowthRankBadge";
import GrowthRankGuideModal from "./GrowthRankGuideModal";
import GrowthRankProgress from "./GrowthRankProgress";
import GrowthSeasonStars from "./GrowthSeasonStars";
import GrowthSeasonTimeline, { type SeasonTimelineEvent } from "./GrowthSeasonTimeline";

const pointSources = [
  ["challengePoints", "growth.rank.sourceChallenges"],
  ["reviewPoints", "growth.rank.sourceReviews"],
  ["diaryPoints", "growth.rank.sourceDiary"],
  ["taskPoints", "growth.rank.sourceTasks"],
] as const;

function RankBreakdown({ rank }: { rank: GrowthSeasonRank }) {
  const { t } = useT();
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2 text-caption text-muted">
      {pointSources.map(([key, label]) => (
        <div key={key} className="flex items-baseline gap-2">
          <dt>{t[label]}</dt>
          <dd className="font-medium tabular-nums text-secondary">{rank[key]}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Season hero. Intentionally not wrapped in SectionCard: it sits directly on
 * the page surface so the badge reads as the focal point above the challenge
 * cards.
 */
export default function GrowthSeasonRankCard({
  season,
  ordinal,
  events = [],
  onOpenEvent,
}: {
  season: GrowthSeason;
  ordinal: number;
  /** Settled challenges drawn as nodes on the season time rail. */
  events?: SeasonTimelineEvent[];
  /** Clicking a rail node opens that challenge. */
  onOpenEvent?: (challengeId: number) => void;
}) {
  const { t } = useT();
  const [cardRef, { width }] = useElementSize<HTMLElement>();
  const [guideOpen, setGuideOpen] = useState(false);
  const rank = season.rank;
  const points = rank ? seasonRankTotal(rank) : 0;
  const index = seasonRankDisplayIndex(rank, points);
  const palette = seasonRankColor(index);
  const settled = season.closedAt !== null;
  const wide = width >= 720;
  const { code, name } = splitSeasonTitle(season.title, ordinal);
  const quarter = seasonQuarterName(seasonQuarterYear(season.startDate), seasonQuarterOf(season.startDate));
  const prestige = seasonPrestige(points);
  const hasPrestige = rank !== null && prestige.star > 0;

  return (
    <section ref={cardRef} className="pb-5">
      <div
        className={`flex rounded-card ${rank ? "gap-8 px-[clamp(12px,3%,36px)] py-6" : ""} ${wide && rank ? "items-center" : "flex-col items-center"}`}>
        {rank && (
          <div className={`flex shrink-0 flex-col items-center gap-2 ${wide ? "w-[clamp(200px,29%,280px)]" : "w-[clamp(144px,30%,184px)]"}`}>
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
                className="relative w-full motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:hover:scale-[1.02]"
              />
            </div>
            {hasPrestige && (
              <GrowthSeasonStars star={prestige.star} color={palette.name} showNext />
            )}
          </div>
        )}
        <div className="w-full min-w-0 space-y-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <SeasonCodeBadge code={code} palette={rank ? palette : undefined} />
            <span
              className="whitespace-nowrap text-control font-medium tabular-nums text-secondary"
              style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}
            >
              {quarter}
            </span>
          </div>

          <GrowthDisplayTitle
            tier="l"
            glowColor={palette.glow}
            className="min-w-0 break-words text-primary"
          >
            {name}
          </GrowthDisplayTitle>

          {rank ? (
            <>
              <GrowthRankProgress key={season.id} points={points} current={index} settled={settled} />
              <RankBreakdown rank={rank} />
            </>
          ) : (
            <p className="flex items-center gap-2 text-body text-muted">
              <Trophy size={16} />
              {t["growth.rank.noRecord"]}
            </p>
          )}

          <GrowthSeasonTimeline
            startDate={season.startDate}
            endDate={season.endDate}
            settled={settled}
            events={events}
            onOpen={onOpenEvent}
          />
        </div>
      </div>
      <GrowthRankGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </section>
  );
}
