import { CalendarRange, Check } from "lucide-react";
import DashedCard from "../DashedCard";
import { useT } from "../../i18n";
import { tagColor, type TagColorKey } from "../../lib/colors";
import { parseDateKey } from "../../lib/dates";
import { coverImageStyle } from "../../lib/imageFocus";
import { useHorizontalWheel } from "../../lib/useHorizontalWheel";
import { growthCoverUrl } from "../../lib/growth";
import { CHALLENGE_STATUS_KEYS } from "./labels";
import GrowthDisplayTitle from "./GrowthDisplayTitle";
import type { GrowthChallenge, GrowthSeason } from "../../shared/models";

interface Props {
  season: GrowthSeason;
  /** 1-based ordinal among all seasons, oldest first. */
  ordinal: number;
  challenges: GrowthChallenge[];
  /** Omit the callback to render a read-only poster (e.g. on the chronicle). */
  onOpenChallenge?: (challenge: GrowthChallenge) => void;
  /** Collapse the path and outcome until the surrounding `group` is hovered. */
  expandable?: boolean;
}

const DAY = 86_400_000;

function dayMath(season: GrowthSeason) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = parseDateKey(season.startDate) ?? today;
  const end = parseDateKey(season.endDate) ?? start;
  const total = Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY) + 1);
  const rawElapsed = Math.round((today.getTime() - start.getTime()) / DAY) + 1;
  return {
    total,
    elapsed: Math.min(total, Math.max(0, rawElapsed)),
    remaining: Math.max(0, total - rawElapsed),
  };
}

export default function GrowthSeasonPoster({
  season,
  ordinal,
  challenges,
  onOpenChallenge,
  expandable = false,
}: Props) {
  const { t } = useT();
  const palette = tagColor(season.theme as TagColorKey);
  // The challenge path scrolls sideways with the wheel; the scrollbar stays
  // hidden. The ref is a callback so it survives an empty path turning into a
  // list while the poster stays mounted (switching seasons).
  const pathListRef = useHorizontalWheel<HTMLOListElement>();
  const { total, elapsed, remaining } = dayMath(season);
  const mine = challenges.filter((challenge) => challenge.seasonId === season.id);
  const closed = season.closedAt !== null;
  const coverUrl = season.cover ? growthCoverUrl(season.cover) : null;

  /** Semi-transparent theme fill, so the poster (and photo) shows through a bit. */
  const tint = (percent: number) => `color-mix(in srgb, ${palette.bar} ${percent}%, transparent)`;

  // A key light pools behind the title and a faint counter-light keeps the
  // bottom-right corner alive. Each wash fades straight to transparent at 100%
  // — mid stops and short fades are what read as visible rings / “steps” on the
  // dark surface. A cover photo only adds a masked image; nothing paints with
  // the overlay token, so the challenge path never sits on a black scrim.
  const posterBackground = [
    `radial-gradient(120% 140% at 10% -18%, ${tint(coverUrl ? 20 : 15)} 0%, transparent 100%)`,
    `radial-gradient(75% 95% at 100% 115%, ${tint(coverUrl ? 6 : 5)} 0%, transparent 100%)`,
    `linear-gradient(155deg, ${palette.bg} 0%, transparent 80%)`,
  ].join(", ");

  const backgroundStyle = {
    backgroundImage: posterBackground,
    backgroundColor: "rgb(var(--c-surface))",
  };

  return (
    <section
      className="relative overflow-hidden rounded-card p-5 ring-1 ring-strong/40"
      style={backgroundStyle}
    >
      {coverUrl && (
        <span
          aria-hidden
          className="pointer-events-none absolute -inset-px"
          style={{
            // The horizontal reveal keeps the left plate clean; the vertical
            // fade hands the bottom band back to the theme plate, so the
            // challenge path never reads on top of the photo.
            WebkitMaskImage:
              "linear-gradient(90deg, transparent 0%, transparent 25%, black 100%), linear-gradient(180deg, black 0%, black 52%, transparent 94%)",
            WebkitMaskComposite: "source-in",
            maskImage:
              "linear-gradient(90deg, transparent 0%, transparent 25%, black 100%), linear-gradient(180deg, black 0%, black 52%, transparent 94%)",
            maskComposite: "intersect",
          }}
        >
          <img
            src={coverUrl}
            alt=""
            className="h-full w-full select-none object-cover opacity-60"
            style={coverImageStyle(season.coverTransform)}
          />
        </span>
      )}

      <div className="relative flex min-w-0 items-start gap-3">
        <span
          aria-hidden
          className="mt-0.5 h-8 w-1 flex-shrink-0 rounded-full"
          style={{
            backgroundColor: palette.bar,
            boxShadow: `0 0 6px color-mix(in srgb, ${palette.bar} 65%, transparent), 0 0 16px color-mix(in srgb, ${palette.bar} 32%, transparent)`,
          }}
        />
        <GrowthDisplayTitle
          as="h2"
          tier="l"
          glowColor={palette.bar}
          className="min-w-0 break-words text-primary"
        >
          {season.title}
        </GrowthDisplayTitle>
      </div>

      <div
        className={
          expandable
            ? "grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none group-hover:grid-rows-[1fr] group-focus-visible:grid-rows-[1fr]"
            : undefined
        }
      >
        <div className={expandable ? "overflow-hidden" : undefined}>
          <div className="relative mt-4">
        <GrowthDisplayTitle
          as="span"
          tier="s"
          glowColor={palette.bar}
          className="block text-primary"
        >
          {`S${ordinal}`}
        </GrowthDisplayTitle>
        <div className="mb-2 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption tabular-nums text-secondary">
          {closed && <span>{t["growth.poster.closed"]}</span>}
          <span className="inline-flex items-center gap-1">
            <CalendarRange size={12} />
            {season.startDate} → {season.endDate}
          </span>
          <span>
            · {t["growth.poster.dayCounter"]
              .replace("{day}", String(elapsed))
              .replace("{total}", String(total))}
          </span>
          <span>
            ·{" "}
            {remaining > 0
              ? t["growth.poster.remaining"].replace("{days}", String(remaining))
              : t["growth.poster.expired"]}
          </span>
        </div>

        {mine.length === 0 ? (
          <DashedCard
            shape="control"
            className="flex h-9 w-full items-center justify-center text-caption text-faint"
          >
            {t["growth.poster.noChallenges"]}
          </DashedCard>
        ) : (
          <ol
            ref={pathListRef}
            className="flex items-center gap-1 overflow-x-auto scrollbar-none pb-1"
          >
            {mine.map((challenge, index) => {
              const passed = challenge.status === "passed";
              const open = challenge.status === "open";
              // Resolved challenges are solid theme colour; unfinished ones keep
              // an opaque tinted plate (mixed with the surface, not alpha) so the
              // chip stays readable even where the cover photo shows through.
              const chipStyle = passed
                ? { backgroundColor: palette.bar, color: "rgb(var(--on-accent))" }
                : {
                    backgroundColor: `color-mix(in srgb, ${palette.bar} ${open ? 18 : 8}%, rgb(var(--c-surface)))`,
                  };
              const chipBody = (
                <>
                  {passed ? (
                    <Check size={12} className="flex-shrink-0" />
                  ) : (
                    <span
                      className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
                      style={{
                        backgroundColor: open ? palette.bar : "transparent",
                      }}
                    />
                  )}
                  <span className="truncate">{challenge.title}</span>
                </>
              );
              const chipTitle = `${challenge.title} · ${t[CHALLENGE_STATUS_KEYS[challenge.status]]}`;
              return (
                <li key={challenge.id} className="flex flex-shrink-0 items-center gap-1">
                  {index > 0 && (
                    <span
                      aria-hidden
                      className="h-px w-4"
                      style={{
                        // Both states must read as a link on the tinted poster;
                        // only the passed segment goes full theme colour.
                        backgroundColor: passed
                          ? palette.bar
                          : `color-mix(in srgb, ${palette.bar} 35%, rgb(var(--c-strong)))`,
                      }}
                    />
                  )}
                  {onOpenChallenge ? (
                    <button
                      type="button"
                      onClick={() => onOpenChallenge(challenge)}
                      title={chipTitle}
                      className={`flex h-7 max-w-[190px] items-center gap-1.5 rounded-chip border px-2 text-caption transition-colors ${
                        passed
                          ? "border-transparent"
                          : open
                            ? "border-strong/60 text-secondary hover:border-strong"
                            : "border-dashed border-strong/50 text-faint"
                      }`}
                      style={chipStyle}
                    >
                      {chipBody}
                    </button>
                  ) : (
                    <span
                      title={chipTitle}
                      className={`flex h-7 max-w-[190px] items-center gap-1.5 rounded-chip border px-2 text-caption ${
                        passed
                          ? "border-transparent"
                          : open
                            ? "border-strong/60 text-secondary"
                            : "border-dashed border-strong/50 text-faint"
                      }`}
                      style={chipStyle}
                    >
                      {chipBody}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {closed && season.outcome && (
        <div className="relative mt-3 rounded-control border border-strong/40 bg-surface/60 px-3 py-2">
          <span className="block text-caption text-muted">
            {t["growth.poster.outcome"]}
          </span>
          <p className="mt-1 whitespace-pre-wrap text-caption leading-relaxed text-secondary">
            {season.outcome}
          </p>
        </div>
      )}
        </div>
      </div>
    </section>
  );
}
