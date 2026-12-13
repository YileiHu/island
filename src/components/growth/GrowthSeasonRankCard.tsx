import { useState } from "react";
import { Trophy } from "lucide-react";
import GlowBadge from "../GlowBadge";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { daysUntil, shortDateRange } from "../../lib/dates";
import { seasonRankColor } from "../../lib/colors";
import { splitSeasonTitle } from "../../lib/growth";
import type { GrowthSeason, GrowthSeasonRank } from "../../shared/models";
import { SEASON_RANKS, seasonRankDisplayIndex, seasonRankTotal, seasonPrestige, PRESTIGE_STAR_STEP } from "../../shared/seasonRank";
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
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-caption text-muted">
      {pointSources.map(([key, label]) => (
        <div key={key} className="flex justify-between gap-2">
          <dt>{t[label]}</dt>
          <dd className="tabular-nums text-secondary">{rank[key]}</dd>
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
  const days = daysUntil(season.endDate) ?? 0;
  const state = settled
    ? t["growth.seasonClosed"]
    : days < 0
      ? t["growth.seasonExpired"]
      : t["growth.seasonRemaining"].replace("{days}", String(days));
  const expired = !settled && days < 0;
  const { code, name } = splitSeasonTitle(season.title, ordinal);
  const dates = shortDateRange(season.startDate, season.endDate);
  // Past the last rank the wave switches to the current prestige star, so it
  // keeps moving instead of sitting full until the season ends.
  const prestige = seasonPrestige(points);
  const hasPrestige = rank !== null && prestige.star > 0;

  return (
    <section ref={cardRef} className="pb-5">
      <div
        style={rank ? {
          backgroundImage: `radial-gradient(ellipse at ${wide ? "19% 45%" : "50% 88px"}, ${palette.tint}, transparent 64%)`,
        } : undefined}
        className={`flex rounded-card ${rank ? "gap-8 px-[clamp(12px,3%,36px)] py-6" : ""} ${wide && rank ? "items-center" : "flex-col items-center"}`}>
        {rank && (
          <div className="flex shrink-0 flex-col items-center gap-2">
            <div
              role="button"
              tabIndex={0}
              aria-label={t["growth.rankGuide.open"]}
              title={t["growth.rankGuide.open"]}
              onClick={() => setGuideOpen(true)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                setGuideOpen(true);
              }}
              className="relative cursor-pointer rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-full opacity-70 blur-2xl"
                style={{ backgroundColor: palette.tint }}
              />
              <svg aria-hidden viewBox="0 0 200 200" className="pointer-events-none absolute inset-0 size-full" fill="none" stroke={palette.name}>
                <circle cx="100" cy="100" r="98" opacity=".18" strokeWidth=".6" />
                <circle cx="100" cy="100" r="94" pathLength="120" strokeDasharray=".14 .86" opacity=".32" strokeWidth="3" />
              </svg>
              <GrowthRankBadge
                seasonId={season.id}
                settled={settled}
                stars={prestige.star}
                index={index}
                className={`relative ${wide ? "w-[240px]" : "w-40"} motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out motion-safe:hover:scale-[1.02]`}
                glowColor={palette.glow}
              />
            </div>
            <GrowthDisplayTitle
              as="span"
              tier="s"
              glowColor={palette.glow}
              className="text-center text-primary"
            >
              {t[`growth.rank.${SEASON_RANKS[index].key}`]}
            </GrowthDisplayTitle>
            {hasPrestige && (
              <GrowthSeasonStars star={prestige.star} color={palette.name} showNext />
            )}
          </div>
        )}
        <div className="w-full min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <SeasonCodeBadge code={code} palette={rank ? palette : undefined} />
              <span
                className="whitespace-nowrap text-control font-medium tabular-nums text-secondary"
                style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}
              >
                {dates.range}{" "}
                <span style={{ color: palette.name }}>[{dates.year}]</span>
              </span>
            </span>
            <GlowBadge
              title={state}
              muted={settled}
              tone={expired ? "warning" : "accent"}
              palette={expired ? undefined : palette}
            >
              {state}
            </GlowBadge>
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
              <GrowthRankProgress
                points={points}
                current={index}
                showScore
                lane={
                  hasPrestige
                    ? {
                        value: prestige.into,
                        max: PRESTIGE_STAR_STEP,
                        marks: [prestige.star, prestige.star + 1],
                      }
                    : undefined
                }
              />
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
            events={events}
            onOpen={onOpenEvent}
          />
        </div>
      </div>
      <GrowthRankGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </section>
  );
}
