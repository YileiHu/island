import { useMemo, useState } from "react";
import { DISPLAY_TITLE_FONT_FAMILY } from "../../lib/displayTitle";
import FloatingTooltip from "../FloatingTooltip";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { dateKey, dateRatioInRange, shortDateKey } from "../../lib/dates";
import { seasonRankColor } from "../../lib/colors";
import type { RankActivityPage } from "../../shared/models";
import { SEASON_RANKS } from "../../shared/seasonRank";

const LABEL_GAP = 6;

export default function GrowthSeasonTimeline({
  startDate, endDate, events, settled, progressColor,
}: {
  startDate: string;
  endDate: string;
  events: RankActivityPage["timeline"];
  settled: boolean;
  progressColor: string;
}) {
  const { t } = useT();
  const [hovered, setHovered] = useState<string | null>(null);
  const [railRef, { width }] = useElementSize<HTMLDivElement>();
  const groups = useMemo(() => events.flatMap(({ day, promotions }) => {
    if (day < startDate || day > endDate || !promotions.length) return [];
    const ratio = dateRatioInRange(startDate, endDate, day);
    if (ratio === null) return [];
    const highest = promotions[promotions.length - 1];
    const color = seasonRankColor(SEASON_RANKS.findIndex(rank => rank.key === highest)).name;
    const titles = promotions.map(tier =>
      t["growth.activity.promotion"].replace("{rank}", t[`growth.rank.${tier}`]));
    return [{ date: day, ratio, color, titles }];
  }), [events, startDate, endDate, t]);

  const today = dateKey(new Date());
  const running = !settled && today >= startDate && today <= endDate;
  const progress = settled || today > endDate ? 1
    : running ? (dateRatioInRange(startDate, endDate, today) ?? 0) : 0;

  // One row of dates above the rail: today first (it is the reference point),
  // then the nodes in order. A label that would collide with one already kept
  // is simply dropped — its dot still carries the date in the hover hint.
  const labels = useMemo(() => {
    if (width <= 0) return [];
    const ordered = [
      ...(running
        ? [
            {
              key: "today",
              text: `${t["date.today"]} ${shortDateKey(today)}`,
              ratio: progress,
              half: 40,
            },
          ]
        : []),
      ...groups.map((group) => ({
        key: group.date,
        text: shortDateKey(group.date),
        ratio: group.ratio,
        half: 18,
      })),
    ];
    // Compare the same clamped label boxes that are rendered at the rail edges.
    const kept: ((typeof ordered)[number] & { center: number })[] = [];
    for (const item of ordered) {
      if (width < 2 * item.half) continue;
      const center = Math.max(item.half, Math.min(width - item.half, item.ratio * width));
      const collides = kept.some(
        (other) => Math.abs(other.center - center) < other.half + item.half + LABEL_GAP,
      );
      if (!collides) kept.push({ ...item, center });
    }
    return kept.sort((a, b) => a.ratio - b.ratio);
  }, [groups, width, running, progress, today, t]);

  return (
    <div role="group" aria-label={t["growth.timeline.title"]} className="mb-4 px-1">
      <div ref={railRef} className="relative pt-5">
        {labels.map((label) => (
          <span
            key={label.key}
            className="pointer-events-none absolute top-0 -translate-x-1/2 whitespace-nowrap text-caption tabular-nums text-tertiary"
            style={{
              left: label.center,
              fontFamily: DISPLAY_TITLE_FONT_FAMILY,
              color: label.key === "today" ? progressColor : undefined,
            }}
          >
            {label.text}
          </span>
        ))}
        <div className="relative h-px bg-faint/60">
          <span
            aria-hidden
            className="absolute inset-y-0 left-0"
            style={{ width: `${progress * 100}%`, backgroundColor: progressColor }}
          />
          {groups.map((group, index) => {
            // Split the hit area at the midpoint between consecutive promotions.
            const left = group.ratio * width;
            const before = groups[index - 1];
            const after = groups[index + 1];
            const start = before ? Math.min(9, (left - before.ratio * width) / 2) : 9;
            const end = after ? Math.min(9, (after.ratio * width - left) / 2) : 9;
            return (
              <div
                key={group.date}
                role="img"
                tabIndex={0}
                aria-label={[group.date, ...group.titles].join(" ")}
                onMouseEnter={() => setHovered(group.date)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(group.date)}
                onBlur={() => setHovered(null)}
                onKeyDown={event => { if (event.key === "Escape") setHovered(null); }}
                className="absolute top-1/2 h-5 -translate-y-1/2 cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]"
                style={{ left: left - start, width: start + end }}
              >
                <span
                  className="pointer-events-none absolute top-1/2 size-[7px] -translate-x-1/2 -translate-y-1/2 rotate-45 ring-1 ring-base"
                  style={{ left: start, backgroundColor: group.color }}
                />
                {hovered === group.date && (
                  <FloatingTooltip className={`absolute bottom-full mb-1 ${
                    group.ratio < 0.3 ? "left-0" : group.ratio > 0.7 ? "right-0" : "left-1/2 -translate-x-1/2"
                  }`}>
                    <span className="block tabular-nums text-tertiary">{group.date}</span>
                    {group.titles.map(title => (
                      <span key={title} className="mt-0.5 block text-secondary">{title}</span>
                    ))}
                  </FloatingTooltip>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex justify-between text-caption tabular-nums text-tertiary" style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}>
          <span>{shortDateKey(startDate)}</span>
          <span>{shortDateKey(endDate)}</span>
        </div>
      </div>
    </div>
  );
}
