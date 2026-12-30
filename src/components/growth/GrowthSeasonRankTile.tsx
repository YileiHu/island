import type { ComponentProps } from "react";
import { Sparkle } from "lucide-react";
import { useT } from "../../i18n";
import { seasonRankColor } from "../../lib/colors";
import type { GrowthSeasonRank } from "../../shared/models";
import { SEASON_RANKS, seasonPrestige, seasonRankDisplayIndex, seasonRankTotal } from "../../shared/seasonRank";
import Button from "../Button";
import GrowthRankBadge from "../GrowthRankBadge";
import styles from "./GrowthMedalCase.module.css";

/** Keep the recess and contact shadow stationary when the carving lifts. */
export function SealSlot(props: Omit<ComponentProps<typeof GrowthRankBadge>, "className">) {
  return (
    <span className={styles.socket} aria-hidden>
      <span className={styles.seal}>
        <GrowthRankBadge {...props} className="w-full" />
      </span>
    </span>
  );
}

export default function GrowthSeasonRankTile({ label, rank, selected, onOpen }: {
  label: string;
  rank: GrowthSeasonRank;
  selected: boolean;
  onOpen: () => void;
}) {
  const { t } = useT();
  const points = seasonRankTotal(rank);
  const index = seasonRankDisplayIndex(rank, points);
  const tier = t[`growth.rank.${SEASON_RANKS[index].key}`];
  const stars = index === SEASON_RANKS.length - 1 ? seasonPrestige(points).star : 0;
  const score = t["growth.rank.points"].replace("{points}", String(points));
  const action = t["growth.medals.open"];

  return (
    <Button variant="plain" size="xs" className={styles.medal} aria-current={selected}
      onClick={onOpen} title={`${action} · ${label}`}>
      <span className="sr-only">{action}</span>
      <SealSlot index={index} />
      <span className={styles.plate}>
        <span className="block truncate text-body font-semibold">{label}</span>
        <span className="flex flex-wrap items-center justify-center gap-x-1.5 font-sans text-caption tabular-nums">
          <span style={{ color: seasonRankColor(index).name }}>{tier}</span>
          {stars > 0 && (
            <span className="inline-flex items-center gap-0.5">
              <Sparkle size={12} fill="currentColor" aria-hidden />
              <span aria-hidden>{stars}</span>
              <span className="sr-only">{t["growth.medals.stars"].replace("{count}", String(stars))}</span>
            </span>
          )}
          <span>{score}</span>
        </span>
      </span>
    </Button>
  );
}
