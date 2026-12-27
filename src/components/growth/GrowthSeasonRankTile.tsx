import type { KeyboardEvent, ReactNode } from "react";
import { Sparkle } from "lucide-react";
import { useT } from "../../i18n";
import { seasonRankColor } from "../../lib/colors";
import { shortDateRange, dateKey } from "../../lib/dates";
import { splitSeasonTitle } from "../../lib/growth";
import type { GrowthSeason } from "../../shared/models";
import {
  SEASON_RANKS,
  seasonPrestige,
  seasonRankDisplayIndex,
  seasonRankTotal,
} from "../../shared/seasonRank";
import {
  seasonQuarterCode,
  seasonQuarterRange,
  type SeasonQuarter,
} from "../../shared/seasonQuarter";
import DiamondRule from "../DiamondRule";
import { DISPLAY_TITLE_FONT_FAMILY, seasonTitleStyle } from "../../lib/displayTitle";
import DisplayTitle from "../DisplayTitle";
import GrowthRankBadge from "../GrowthRankBadge";
import emptyBadge from "./assets/rank-empty.png";

/**
 * The badge box borrows the tile's padding and a little more so the artwork
 * reads as big as the column allows: the PNGs carry ~11% transparent padding on
 * each side, and the overhang lands on those pixels. Shared with the empty
 * quarter slot so both line up on the same axis.
 */
const BADGE_BOX = "-mx-5 w-[calc(100%+2.5rem)] max-w-[192px] shrink-0";

/**
 * S tier line box (20px × 1.25). Every score row reserves it so a number, a
 * "no record" note and an empty slot keep the badge on the same horizontal line.
 */
const SCORE_ROW_BOX = "flex min-h-[25px] min-w-0 items-center justify-center gap-1.5";

/**
 * One row of a season tile: code, badge, score, name, dates. Every row has a
 * fixed height (the name reserves two lines), so four tiles in a row put their
 * badges on exactly the same line no matter what each one contains — the empty
 * quarter slot is the same frame with placeholder values rather than a shorter
 * cousin.
 */
function SeasonTileFrame({
  code,
  badge,
  accent,
  score,
  name,
  title,
  dates,
  tone = "primary",
  onOpen,
  ariaLabel,
}: {
  code: string;
  badge?: ReactNode;
  accent?: string;
  score: ReactNode;
  name: string;
  title?: string;
  dates: string;
  /** `faint` is the empty slot: same frame, dimmed values. */
  tone?: "primary" | "faint";
  onOpen?: () => void;
  ariaLabel?: string;
}) {
  const faint = tone === "faint";
  const activate = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!onOpen) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpen();
    }
  };
  return (
    <div
      role={onOpen ? "button" : undefined}
      tabIndex={onOpen ? 0 : undefined}
      aria-label={ariaLabel}
      onClick={onOpen}
      onKeyDown={activate}
      data-state-layer={onOpen ? "" : undefined}
      className={`flex h-full w-full min-w-0 flex-col items-center gap-1 rounded-card px-3 py-4 text-center ${
        onOpen
          ? "transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[var(--accent)]"
          : ""
      }`}
    >
      <span
        className={`flex w-full max-w-[160px] items-center gap-2 text-body font-semibold tabular-nums tracking-[0.08em] ${
          faint ? "text-faint" : "text-secondary"
        }`}
        style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY, color: accent }}
      >
        <DiamondRule inheritColor />
        <span className="min-w-0 truncate">{code}</span>
        <DiamondRule inheritColor mirror />
      </span>
      <span
        className={`${BADGE_BOX} pointer-events-none`}
        style={accent ? {
          backgroundImage: `radial-gradient(closest-side, color-mix(in srgb, ${accent} 18%, transparent), transparent)`,
        } : undefined}
      >
        {badge ?? (
          <img
            src={emptyBadge}
            alt=""
            className={`block aspect-square w-full select-none object-contain ${faint ? "opacity-45" : ""}`}
            draggable={false}
          />
        )}
      </span>
      <span className={SCORE_ROW_BOX}>{score}</span>
      <span
        style={faint ? undefined : seasonTitleStyle}
        className={`mt-1 line-clamp-2 min-h-[2lh] w-full break-words text-body font-semibold leading-snug ${
          faint ? "text-faint" : "text-primary"
        }`}
        data-tooltip={title}
      >
        {name}
      </span>
      <span className={`text-caption tabular-nums ${faint ? "text-faint" : "text-muted"}`}>
        {dates}
      </span>
    </div>
  );
}

/**
 * Quarter slot with no season yet: an empty frame waiting for its season, with
 * the quarter's own code and date range so the row still reads as four slots.
 * Wording splits on the quarter being over: a past quarter never got a season
 * (they are only created while the app runs inside one), so "not started" would
 * read wrong there — it is just a quarter without a season.
 */
export function GrowthSeasonSlotPlaceholder({
  year,
  quarter,
}: {
  year: number;
  quarter: SeasonQuarter;
}) {
  const { t } = useT();
  const range = seasonQuarterRange(year, quarter);
  const ended = range.endDate < dateKey(new Date());
  return (
    <SeasonTileFrame
      code={seasonQuarterCode(quarter)}
      score={<span className="text-caption text-faint">—</span>}
      name={t[ended ? "growth.chronicle.seasonPast" : "growth.chronicle.seasonPending"]}
      dates={shortDateRange(range.startDate, range.endDate).range}
      tone="faint"
    />
  );
}

/** Single-year quarters and the all-years wall share the same frameless layout. */
export default function GrowthSeasonRankTile({
  season,
  ordinal,
  onOpen,
}: {
  season: GrowthSeason;
  ordinal: number;
  onOpen: () => void;
}) {
  const { t } = useT();
  const rank = season.rank;
  const points = rank ? seasonRankTotal(rank) : 0;
  const index = seasonRankDisplayIndex(rank, points);
  const palette = seasonRankColor(index);
  const prestige = seasonPrestige(points);
  // Past the last rank the score keeps climbing, so it no longer says anything
  // about how good the season was — the star count is the real headline there.
  const stars = index === SEASON_RANKS.length - 1 ? prestige.star : 0;
  const { code, name } = splitSeasonTitle(season.title, ordinal);
  const dates = shortDateRange(season.startDate, season.endDate);

  return (
    <SeasonTileFrame
      code={code}
      accent={rank ? palette.name : undefined}
      ariaLabel={`${t["growth.chronicle.openSeason"]} · ${season.title}`}
      onOpen={onOpen}
      badge={rank ? <GrowthRankBadge index={index} className="w-full !animate-none" /> : undefined}
      score={
        rank ? (
          <>
            {stars > 0 && (
              <Sparkle
                size={14}
                strokeWidth={1.5}
                fill="currentColor"
                aria-hidden
                style={{ color: palette.name }}
              />
            )}
            <DisplayTitle
              as="span"
              tier="s"
              glowColor={palette.glow}
              style={{ color: palette.name }}
            >
              {stars > 0 ? stars : points}
            </DisplayTitle>
          </>
        ) : (
          <span className="text-caption text-muted">{t["growth.rank.noRecord"]}</span>
        )
      }
      name={name}
      title={season.title}
      dates={dates.range}
    />
  );
}
