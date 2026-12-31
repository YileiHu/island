import { useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import Button from "../Button";
import Collapse from "../Collapse";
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
import { GrowthMedalCaseButton, SealCaseFrame } from "./GrowthMedalCase";
import { SealSlot } from "./GrowthSeasonRankTile";
import caseStyles from "./GrowthMedalCase.module.css";
import GrowthRankProgress, { GrowthRankPoints, GrowthRankStatus } from "./GrowthRankProgress";
import GrowthSeasonStars from "./GrowthSeasonStars";
import styles from "./ExpeditionBoard.module.css";

export default function GrowthSeasonRankCard({
  season,
  ordinal,
  onOpenCase,
  onEdit,
  activityTrigger,
  activityOpen,
}: {
  season: GrowthSeason;
  ordinal: number;
  onOpenCase: () => void;
  onEdit: () => void;
  activityTrigger: ReactNode;
  activityOpen: boolean;
}) {
  const { t } = useT();
  const [cardRef, { width }] = useElementSize<HTMLElement>({ measureOnMount: true });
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
  const editLabel = `${name} · ${t["growth.editSeason"]}`;
  const quarter = seasonQuarterName(seasonQuarterYear(season.startDate), seasonQuarterOf(season.startDate));
  const period = name === quarter ? shortDateRange(season.startDate, season.endDate).range : quarter;
  const prestige = seasonPrestige(points);
  const tier = t[`growth.rank.${SEASON_RANKS[index].key}`];

  return (
    <section ref={cardRef} className="mb-7 pt-6 [container-type:inline-size]">
      <header className={`${styles.masthead} ${rank ? styles.ranked : ""}`}>
        {rank && (
          <SealCaseFrame single>
            <SealSlot seasonId={season.id} settled={settled} stars={prestige.star} index={index} />
            <Button variant="plain" size="xs"
              aria-label={`${tier} · ${t["growth.medals.openCase"]}`} title={t["growth.medals.openCase"]}
              aria-haspopup="dialog" className={caseStyles.badge} onClick={onOpenCase} />
          </SealCaseFrame>
        )}
        <div className={`${caseStyles.plaque} ${styles.inscription}`}>
          <div className={`${styles.details} min-w-0 space-y-3`}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption font-medium tabular-nums text-secondary">
              {name !== code && (
                <span className="text-body font-semibold tracking-widest text-primary" style={seasonTitleStyle}>
                  {code}
                </span>
              )}
              <span style={seasonTitleStyle}>{period}</span>
              {status && <span className="inline-flex items-center gap-3"><ChapterMark />{status}</span>}
            </div>
            <h2>
              <Button variant="plain" size="xs" onClick={onEdit} aria-haspopup="dialog"
                title={editLabel} aria-label={editLabel}
                className={`${styles.rename} max-w-full !px-0 !py-1 text-left align-middle`}>
                <DisplayTitle as="span" tier={width < 440 ? "s" : "l"}
                  glowColor={rank ? palette.tint : "var(--accent-muted)"}
                  className="min-w-0 line-clamp-2 break-words tracking-wide text-primary">
                  {name}
                </DisplayTitle>
                <Pencil aria-hidden size={15} className="ml-1 shrink-0" />
              </Button>
            </h2>
            {rank ? (
              <div className="flex max-w-xs flex-wrap items-center gap-x-3 gap-y-1">
                <DisplayTitle as="span" tier="s" glowColor={palette.tint} style={{ color: palette.name }}>{tier}</DisplayTitle>
                <GrowthSeasonStars star={prestige.star} color={palette.name} size={13} />
                {prestige.star > 0 && (
                  <span className="sr-only">{t["growth.medals.stars"].replace("{count}", String(prestige.star))}</span>
                )}
                <span className="flex flex-auto items-center gap-3">
                  <DiamondRule />
                  <DisplayTitle as="span" tier="s" glowColor={palette.tint} className="whitespace-nowrap text-primary">
                    <GrowthRankPoints points={points} />
                  </DisplayTitle>
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 text-caption text-secondary">
                <span>{t["growth.rank.noRecord"]}</span>
                <GrowthMedalCaseButton compact={width < 420} onClick={onOpenCase} />
              </div>
            )}
          </div>
          {rank && (
            <div className={styles.chart}>
              <GrowthRankProgress points={points} current={index} />
              <div className={`${styles.legend} text-caption tabular-nums text-secondary`}>
                {!settled && <span><GrowthRankStatus points={points} /></span>}
                {activityTrigger}
              </div>
            </div>
          )}
        </div>
      </header>
      {import.meta.env.DEV && !settled && rank && (
        <Collapse open={activityOpen || testing} unmountOnExit>
          <div className="pt-3 flex flex-wrap items-center justify-center gap-1 text-caption text-secondary">
            {t["growth.rank.preview"]}
            {[-10, 10].map(delta => (
              <Button key={delta} variant="secondary" size="xs"
                disabled={delta < 0 && points === 0}
                onClick={() => setPreview(Math.max(0, points + delta))}>
                {delta > 0 ? "+" : ""}{delta}
              </Button>
            ))}
            {testing && <Button variant="ghost" size="xs" onClick={() => setPreview(null)}>{t["growth.rank.endPreview"]}</Button>}
          </div>
        </Collapse>
      )}
    </section>
  );
}
