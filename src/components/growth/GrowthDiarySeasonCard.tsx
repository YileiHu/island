import { useMemo } from "react";
import { CalendarRange } from "lucide-react";
import Badge from "../Badge";
import SectionCard from "../SectionCard";
import { useT } from "../../i18n";
import { tagColor, type TagColorKey } from "../../lib/colors";
import { daysUntil } from "../../lib/dates";
import type { GrowthChallenge, GrowthSeason } from "../../shared/models";
import GrowthDisplayTitle from "./GrowthDisplayTitle";

interface Props {
  season: GrowthSeason | null;
  challenges: GrowthChallenge[];
  /** Whole-card click: opens the season board with this season selected. */
  onOpenSeason: () => void;
}

/**
 * Compact season summary in the diary's right rail: name, dates, days left,
 * and the running season's open challenges. The card itself is the season link;
 * the challenge rows stay informational so there is only one click target.
 */
export default function GrowthDiarySeasonCard({ season, challenges, onOpenSeason }: Props) {
  const { t } = useT();
  const openChallenges = useMemo(
    () => (season
      ? challenges.filter(
          (challenge) => challenge.seasonId === season.id && challenge.status === "open",
        )
      : []),
    [challenges, season],
  );
  const palette = season ? tagColor(season.theme as TagColorKey) : null;
  const daysLeft = season ? Math.max(0, daysUntil(season.endDate) ?? 0) : 0;

  return (
    <div
      role="button"
      tabIndex={0}
      title={t["growth.diary.seasonOpen"]}
      aria-label={
        season
          ? `${t["growth.diary.seasonOpen"]}: ${season.title}`
          : t["growth.diary.seasonNoActive"]
      }
      onClick={onOpenSeason}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpenSeason();
      }}
      className="flex-shrink-0 cursor-pointer rounded-card transition-shadow hover:shadow-popover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/60"
    >
      {season && palette ? (
        <SectionCard
          title={season.title}
          showHeader={false}
          tintScope="full"
          tintColor={palette}
          className="max-h-[280px]"
          bodyClassName="space-y-3 p-4"
          style={{
            borderColor: palette.name,
            borderWidth: 2,
            // Theme-coloured halo in the top-right corner, layered over the
            // card's full tint so the compact summary doesn't read flat.
            backgroundImage: `radial-gradient(ellipse 90% 110% at 100% -5%, color-mix(in srgb, ${palette.bar} 18%, transparent) 0%, color-mix(in srgb, ${palette.bar} 6%, transparent) 45%, transparent 72%)`,
          }}
        >
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-start gap-2">
              <GrowthDisplayTitle
                tier="s"
                glowColor={palette.bar}
                className="line-clamp-2 min-w-0 flex-1 break-words text-primary"
                title={season.title}
              >
                {season.title}
              </GrowthDisplayTitle>
              <Badge palette={palette} className="mt-1 flex-shrink-0 tabular-nums">
                {t["growth.diary.seasonDays"].replace("{days}", String(daysLeft))}
              </Badge>
            </div>
            <div className="mt-1.5 flex min-w-0 items-center gap-1 text-caption tabular-nums text-muted">
              <CalendarRange
                size={12}
                className="flex-shrink-0"
                style={{ color: palette.name }}
              />
              <span className="truncate">{season.startDate} → {season.endDate}</span>
            </div>
          </div>
          {openChallenges.length > 0 && (
            <ul className="max-h-36 space-y-1 overflow-y-auto">
              {openChallenges.map((challenge) => (
                <li
                  key={challenge.id}
                  className="flex min-w-0 items-center gap-2 text-caption"
                >
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
                    style={{ backgroundColor: palette.bar }}
                  />
                  <span className="min-w-0 flex-1 truncate text-secondary" title={challenge.title}>
                    {challenge.title}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      ) : (
        <SectionCard title={t["growth.diary.seasonNoActive"]} showHeader={false} bodyClassName="p-4">
          <p className="text-caption text-faint">{t["growth.diary.seasonNoActive"]}</p>
        </SectionCard>
      )}
    </div>
  );
}
