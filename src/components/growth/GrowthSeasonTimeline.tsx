import { useMemo, useState } from "react";
import FloatingTooltip from "../FloatingTooltip";
import { useElementSize } from "../useElementSize";
import { useT } from "../../i18n";
import { dateKey, dateRatioInRange, shortDateKey } from "../../lib/dates";
import type { GrowthChallengeStatus } from "../../shared/models";
import { CHALLENGE_STATUS_KEYS } from "./labels";

export interface SeasonTimelineEvent {
  id: number;
  /** Local calendar date (YYYY-MM-DD) the challenge was settled on. */
  date: string;
  title: string;
  status: GrowthChallengeStatus;
}

const DOT_TONE: Record<GrowthChallengeStatus, string> = {
  open: "bg-faint",
  passed: "bg-success",
  failed: "bg-danger",
  abandoned: "bg-faint",
};

/** Minimum horizontal gap between two dates before the later one is dropped. */
const LABEL_GAP = 6;

/**
 * Season time rail: elapsed days as a flat 2px white track, settled challenges
 * as dots on the same axis, and every moment that matters dated above it —
 * dates that would overlap collapse to the one kept first, since a second row
 * of text was more noise than information. The start and end dates sit under
 * the two ends of the rail instead, so the nodes never compete with them.
 * Deliberately flat, thin and colourless — the glowing wave above it is the
 * score, and a second coloured track would make the two unreadable side by
 * side.
 */
export default function GrowthSeasonTimeline({
  startDate,
  endDate,
  events,
  onOpen,
  className = "",
}: {
  startDate: string;
  endDate: string;
  events: SeasonTimelineEvent[];
  /** Clicking a node opens that challenge; a shared day opens its first one. */
  onOpen?: (challengeId: number) => void;
  className?: string;
}) {
  const { t } = useT();
  const [hovered, setHovered] = useState<string | null>(null);
  const [railRef, { width }] = useElementSize<HTMLDivElement>();

  // Settling several challenges on one afternoon should read as one dot with a
  // count, not a stack of dots sitting on the same pixel.
  const groups = useMemo(() => {
    const byDate = new Map<string, SeasonTimelineEvent[]>();
    for (const event of events) {
      // Out-of-range results would clamp onto an edge and lie about the date,
      // so they simply do not get a node.
      if (event.date < startDate || event.date > endDate) continue;
      if (dateRatioInRange(startDate, endDate, event.date) === null) continue;
      const list = byDate.get(event.date);
      if (list) list.push(event);
      else byDate.set(event.date, [event]);
    }
    return [...byDate.entries()]
      .map(([date, items]) => ({
        date,
        items,
        ratio: dateRatioInRange(startDate, endDate, date) ?? 0,
      }))
      .sort((a, b) => a.ratio - b.ratio);
  }, [events, startDate, endDate]);

  const today = dateKey(new Date());
  const running = today >= startDate && today <= endDate;
  const progress = running
    ? (dateRatioInRange(startDate, endDate, today) ?? 0)
    : today > endDate
      ? 1
      : 0;

  // Labels ride above the rail in up to two rows: a season can settle two
  // challenges a week apart, and one row of dates would overlap. The first row
  // that still has room takes the label.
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
              half: 24,
            },
          ]
        : []),
      ...groups.map((group) => ({
        key: group.date,
        text: shortDateKey(group.date),
        ratio: group.ratio,
        half: 12,
      })),
    ];
    const kept: typeof ordered = [];
    for (const item of ordered) {
      const x = item.ratio * width;
      const collides = kept.some(
        (other) =>
          Math.abs(other.ratio * width - x) < other.half + item.half + LABEL_GAP,
      );
      if (!collides) kept.push(item);
    }
    return kept.sort((a, b) => a.ratio - b.ratio);
  }, [groups, width, running, progress, today, t]);

  return (
    <div
      role="img"
      aria-label={t["growth.timeline.title"]}
      className={`relative ${className}`.trim()}
    >
      <div ref={railRef} className="relative pt-[18px]">
        {labels.map((label) => {
          const x = label.ratio * width;
          return (
            <span
              key={label.key}
              className="pointer-events-none absolute whitespace-nowrap text-meta tabular-nums text-muted"
              style={{
                left: x,
                top: 0,
                transform:
                  x < 20 ? undefined : x > width - 20 ? "translateX(-100%)" : "translateX(-50%)",
              }}
            >
              {label.text}
            </span>
          );
        })}
        <div className="relative h-0.5 rounded-full bg-tint/20">
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 rounded-full bg-tint"
            style={{ width: `${progress * 100}%` }}
          />
          {groups.map((group) => {
            const first = group.items[0];
            return (
              <button
                key={group.date}
                type="button"
                onClick={() => onOpen?.(first.id)}
                onMouseEnter={() => setHovered(group.date)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(group.date)}
                onBlur={() => setHovered(null)}
                aria-label={`${shortDateKey(group.date)} ${t[CHALLENGE_STATUS_KEYS[first.status]]} ${first.title}`}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 border-0 bg-transparent p-1 transition-[filter] hover:brightness-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-text)]"
                style={{ left: `${group.ratio * 100}%` }}
              >
                <span
                  className={`block h-1.5 w-1.5 rounded-full ring-2 ring-base ${DOT_TONE[first.status]}`}
                />
                {hovered === group.date && (
                  <FloatingTooltip
                    className={`absolute bottom-full mb-1 max-w-[240px] whitespace-normal ${
                      group.ratio < 0.2
                        ? "left-0"
                        : group.ratio > 0.8
                          ? "right-0"
                          : "left-1/2 -translate-x-1/2"
                    }`}
                  >
                    <span className="block tabular-nums text-faint">{group.date}</span>
                    <span className="mt-0.5 block text-secondary">
                      {group.items.length === 1
                        ? `${t[CHALLENGE_STATUS_KEYS[first.status]]} · ${first.title}`
                        : t["growth.timeline.eventCount"].replace(
                            "{count}",
                            String(group.items.length),
                          )}
                    </span>
                  </FloatingTooltip>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-1.5 flex justify-between text-meta tabular-nums text-faint">
          <span>{shortDateKey(startDate)}</span>
          <span>{shortDateKey(endDate)}</span>
        </div>
      </div>
    </div>
  );
}
