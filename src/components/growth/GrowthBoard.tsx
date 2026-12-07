import { useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  Eye,
  FilePlus2,
  Gauge,
  ListPlus,
  Pencil,
  Plus,
  Settings2,
  Sprout,
  Trash2,
} from "lucide-react";
import ChipTabs from "../ChipTabs";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import SectionCard from "../SectionCard";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import GrowthRadar from "./GrowthRadar";
import GrowthEmptyGuide from "./GrowthEmptyGuide";
import GrowthDomainDistribution from "./GrowthDomainDistribution";
import Button from "../Button";
import SegmentedToggle from "../SegmentedToggle";
import { useT } from "../../i18n";
import type { Translation } from "../../i18n/zh";
import { useContextMenu } from "../../lib/useContextMenu";
import type { MenuItem } from "../ContextMenu";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import {
  capabilityDisplay,
  capabilityGap,
  levelGrade,
  levelIndex,
  levelScore,
  portableShare,
} from "../../lib/growth";
import GrowthGradeMark, {
  GRADE_MARK_FONT_FAMILY,
  GRADE_MARK_FONT_WEIGHT,
  GRADE_MARK_TRACKING,
} from "./GrowthGradeMark";
import {
  SSS_FILL,
  SSS_LETTER,
  SSS_RAINBOW_CONIC,
  gradeColor,
  tagColor,
  type PaletteColor,
  type TagColorKey,
} from "../../lib/colors";
import GrowthLevelBar from "./GrowthLevelBar";
import { LEVEL_NAME_KEYS } from "./labels";
import {
  HalfLifeBadge,
  PortabilityBadge,
  StatusBadge,
} from "./GrowthBadges";

interface Props {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  /**
   * Capability ids any challenge of the running season points at; null when no
   * season runs (the 本赛季 lens is then disabled).
   */
  seasonCapabilityIds: Set<number> | null;
  filterDomainId: number | null;
  onFilterDomain: (domainId: number | null) => void;
  onEditDomains: () => void;
  onOpen: (capability: GrowthCapability) => void;
  onNew: () => void;
  onEditCapability: (capability: GrowthCapability) => void;
  onReviewCapability: (capability: GrowthCapability) => void;
  onAddEvidence: (capability: GrowthCapability) => void;
  onNewTask: (capability: GrowthCapability) => void;
  onDeleteCapability: (capability: GrowthCapability) => void;
}

/** The capability list's lens: the full list, this season's challenges, or the asset view. */
type CapabilityLens = "all" | "season" | "clear";

export default function GrowthBoard({
  domains,
  capabilities,
  seasonCapabilityIds,
  filterDomainId,
  onFilterDomain,
  onEditDomains,
  onOpen,
  onNew,
  onEditCapability,
  onReviewCapability,
  onAddEvidence,
  onNewTask,
  onDeleteCapability,
}: Props) {
  const { t } = useT();
  const [lens, setLens] = useState<CapabilityLens>("all");
  const menuActions = {
    onOpen,
    onEdit: onEditCapability,
    onReview: onReviewCapability,
    onAddEvidence,
    onNewTask,
    onDelete: onDeleteCapability,
  };

  // A running season is the season lens's only precondition; drop back to the
  // full list when the season ends or the data reloads without one.
  useEffect(() => {
    if (seasonCapabilityIds === null) {
      setLens((prev) => (prev === "season" ? "all" : prev));
    }
  }, [seasonCapabilityIds]);

  // List lenses narrow only the capability list; the radar cards always plot
  // the full domain shape. Non-active entries carry their own status treatment.
  const visible = useMemo(
    () =>
      capabilities.filter((cap) => {
        if (lens === "clear") {
          if (cap.status !== "active") return false;
          if (!(cap.portability === "high" && cap.halfLife === "long")) return false;
        }
        if (lens === "season" && !(seasonCapabilityIds?.has(cap.id) ?? false)) return false;
        if (filterDomainId !== null && cap.domainId !== filterDomainId) return false;
        return true;
      }),
    [capabilities, lens, seasonCapabilityIds, filterDomainId],
  );

  const shownDomains = useMemo(
    () => domains.filter((domain) => filterDomainId === null || domain.id === filterDomainId),
    [domains, filterDomainId],
  );


  const share = useMemo(() => portableShare(capabilities), [capabilities]);
  // Weights are relative and need not sum to 1 (the domain modal says so), so
  // the allocation bar normalizes them instead of clipping the tail.
  const weightTotal = useMemo(
    () => domains.reduce((total, domain) => total + domain.weight, 0) || 1,
    [domains],
  );
  const capabilityToolbar = useMemo(
    () => ({
      subtitle: (
        <span className="flex items-center gap-2 text-caption text-faint">
          <span>{t["growth.capabilityCount"].replace("{count}", String(visible.length))}</span>
          {lens === "clear" && share !== null && (
            <span className="tabular-nums text-[var(--accent-text)]">
              {t["growth.portableShare"].replace("{value}", String(Math.round(share * 100)))}
            </span>
          )}
        </span>
      ),
      trailing: (
        <SegmentedToggle
          label={t["growth.capabilityScope"]}
          value={lens}
          options={[
            { value: "all", label: t["growth.clearViewAll"] },
            {
              value: "season",
              label: t["growth.seasonView"],
              disabled: seasonCapabilityIds === null,
            },
            { value: "clear", label: t["growth.clearView"] },
          ]}
          onChange={setLens}
        />
      ),
    }),
    [t, visible.length, lens, share, seasonCapabilityIds],
  );
  useToolbarContribution("growth:capability-actions", capabilityToolbar);

  if (capabilities.length === 0) {
    return (
      <div className="h-full overflow-y-auto p-4">
        <GrowthEmptyGuide
          center
          icon={<Sprout size={24} />}
          eyebrow={t["growth.guide.eyebrow"]}
          title={t["growth.guide.boardTitle"]}
          primary={{ label: t["growth.newCapability"], onClick: onNew, icon: <Plus size={12} /> }}
        />
      </div>
    );
  }

  // Non-empty domain groups for the list below. In overview each group gets
  // its own heading and a divider; a filtered page has a single group.
  const domainGroups = useMemo(
    () =>
      shownDomains
        .map((domain) => ({
          domain,
          rows: visible.filter((cap) => cap.domainId === domain.id),
        }))
        .filter((group) => group.rows.length > 0),
    [shownDomains, visible],
  );

  // The all-capabilities list is shared by both layouts: next to the domain
  // radar in 总览, and alone in a filtered domain page.
  const capabilityList = (
    <SectionCard
      title={t["growth.view.capabilities"]}
      count={visible.length}
      className="flex min-h-[320px] w-full flex-col lg:min-h-[240px] lg:flex-1"
      bodyClassName="motion-stagger min-h-0 flex-1 overflow-y-auto p-3"
    >
        {visible.length === 0 ? (
          <EmptyState
            size="card"
            text={
              lens === "clear"
                ? t["growth.emptyClearView"]
                : lens === "season"
                  ? t["growth.emptySeasonView"]
                  : t["growth.emptyCapabilities"]
            }
          />
        ) : (
          domainGroups.map(({ domain, rows }, groupIndex) => {
            const domainPalette = tagColor(domain.theme as TagColorKey);
            const orderedRows = [...rows].sort((a, b) => b.level - a.level);
            return (
              <div
                key={domain.id}
                className={
                  filterDomainId === null
                    ? `flex items-start gap-2 pb-1 ${
                        groupIndex > 0 ? "mt-1 border-t border-line/50 pt-2" : "pt-1"
                      }`
                    : ""
                }
              >
                {filterDomainId === null && (
                  <DomainGroupLabel
                    name={domain.name}
                    count={rows.length}
                    weight={domain.weight}
                    color={domainPalette}
                  />
                )}
                {filterDomainId === null ? (
                  <div
                    role="group"
                    aria-label={domain.name}
                    className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
                  >
                    {orderedRows.map((cap) => (
                      <CapabilityChip
                        key={cap.id}
                        capability={cap}
                        onOpen={onOpen}
                        menuItems={capabilityMenuItems(cap, t, menuActions)}
                      />
                    ))}
                  </div>
                ) : (
                  <ul>
                    {orderedRows.map((cap) => (
                      <li key={cap.id}>
                        <CapabilityRow
                          capability={cap}
                          compact
                          onOpen={onOpen}
                          menuItems={capabilityMenuItems(cap, t, menuActions)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })
        )}
    </SectionCard>
  );

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto px-4 pb-4 pt-2 lg:overflow-hidden">
      <div className="shrink-0 space-y-2">

        <ChipTabs
          ariaLabel={t["growth.domains"]}
          allLabel={t["growth.view.overview"]}
          value={filterDomainId}
          onChange={onFilterDomain}
          items={domains.map((domain) => {
            const palette = tagColor(domain.theme as TagColorKey);
            return {
              key: domain.id,
              label: domain.name,
              meta: `${Math.round(domain.weight * 100)}%`,
              tone: {
                background: `color-mix(in srgb, ${palette.bar} 20%, transparent)`,
                color: palette.name,
              },
            };
          })}
          trailing={
            <Button
              variant="ghost"
              size="icon-sm"
              title={t["growth.editDomains"]}
              aria-label={t["growth.editDomains"]}
              onClick={onEditDomains}
            >
              <Settings2 size={15} />
            </Button>
          }
        />

        <div
          className="flex h-2 w-full overflow-hidden rounded-chip bg-elevated/50"
          role="img"
          aria-label={t["growth.board.weightBar"]}
        >
          {domains.map((domain) => {
            const dimmed = filterDomainId !== null && filterDomainId !== domain.id;
            return (
              <span
                key={`weight-${domain.id}`}
                title={`${domain.name} · ${Math.round(domain.weight * 100)}%`}
                className="transition-opacity"
                style={{
                  width: `${(domain.weight / weightTotal) * 100}%`,
                  backgroundColor: tagColor(domain.theme as TagColorKey).bar,
                  opacity: dimmed ? 0.22 : 1,
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Below lg the page itself scrolls, so this column must grow with its
          content — a fixed `flex-1` height would park the page's bottom padding
          above the overflow and leave the last cards flush with the edge. */}
      <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:flex-row">
        {filterDomainId === null ? (
          <>
            {/* All domains is the page's overview: the domain radar owns the
                left column and the all-capabilities card fills the right. The
                task card lives in the diary view now. Below lg both columns
                stack and the page scrolls. */}
            <div className="flex min-w-0 flex-col lg:min-h-0 lg:w-[480px] lg:flex-shrink-0 lg:overflow-y-auto xl:w-[520px]">
              {/* The lens narrows only the capability list; the domain radar
                  always plots the full shape. */}
              <GrowthDomainDistribution domains={domains} capabilities={capabilities} />
            </div>
            <div className="flex min-h-[320px] min-w-0 flex-col lg:min-h-0 lg:flex-1">
              {capabilityList}
            </div>
          </>
        ) : (
          <>
            {/* This grid is a scroll container whose rows exactly fill its
                height. A translateY entrance on its direct children would
                briefly grow the scroll height and flash a scrollbar, so the
                cards fade instead. */}
            <div className="grid min-w-0 auto-rows-fr gap-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto grid-cols-1">
            {shownDomains.map((domain, index) => {
              // Domain cards describe the domain itself, so the list lenses do
              // not narrow their radars.
              const rows = capabilities.filter((cap) => cap.domainId === domain.id);
              const domainPalette = tagColor(domain.theme as TagColorKey);
              const listRows = [...rows].sort((a, b) => b.level - a.level);
              const axes = rows.slice(0, 10).map((cap) => {
                const display = capabilityDisplay(cap);
                return {
                  id: cap.id,
                  label: cap.name,
                  score: display.score,
                  targetScore:
                    cap.targetLevel === null ? null : levelScore(cap.targetLevel),
                  status: cap.status,
                };
              });
              const activeFilter = filterDomainId === domain.id;
              return (
                <SectionCard
                  key={domain.id}
                  title=""
                  showHeader={false}
                  className="growth-card-in flex min-h-[220px] flex-col overflow-visible"
                  bodyClassName="flex min-h-0 flex-1 flex-col p-3"
                  style={{ animationDelay: `${index * 60}ms` }}
                >
                  <header className="flex items-baseline gap-2">
                    <span
                      className="h-1.5 w-1.5 self-center rounded-full"
                      style={{ backgroundColor: domainPalette.bar }}
                    />
                    <button
                      type="button"
                      onClick={() => onFilterDomain(activeFilter ? null : domain.id)}
                      title={domain.name}
                      className="min-w-0 truncate text-caption text-muted hover:text-primary"
                    >
                      {domain.name}
                    </button>
                    <span className="ml-auto flex-shrink-0 text-caption tabular-nums text-faint">
                      {Math.round(domain.weight * 100)}% · {rows.length}
                    </span>
                  </header>
                  <div className="mt-1 flex min-h-0 flex-1 items-center justify-center">
                    {axes.length >= 3 ? (
                      <GrowthRadar
                        axes={axes}
                        fallbackSize={160}
                        color={domainPalette.bar}
                        chipColor={domainPalette.name}
                        ariaLabel={domain.name}
                        onAxisClick={(capabilityId) => {
                          const target = rows.find((cap) => cap.id === capabilityId);
                          if (target) onOpen(target);
                        }}
                      />
                    ) : (
                      <ul className="w-full space-y-0.5">
                        <li className="px-1 text-caption text-faint">
                          {t["growth.domainRadar.needThree"]}
                        </li>
                        {listRows.map((cap) => (
                          <li key={cap.id}>
                            <ItemRow
                              onPrimaryClick={() => onOpen(cap)}
                              menuItems={capabilityMenuItems(cap, t, menuActions)}
                              className={`text-caption ${
                                cap.status === "archived"
                                  ? "opacity-70"
                                  : cap.status === "observe"
                                    ? "opacity-90"
                                    : ""
                              }`}
                              title={<span className="truncate text-caption text-secondary">{cap.name}</span>}
                              meta={
                                <span className="flex flex-shrink-0 items-center gap-2">
                                  {cap.status !== "active" && <StatusBadge value={cap.status} />}
                                  <GrowthGradeMark level={cap.level} size="sm" />
                                </span>
                              }
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </SectionCard>
              );
            })}
          </div>
          <div className="flex min-w-0 flex-col lg:min-h-0 lg:w-[400px] lg:flex-shrink-0 lg:overflow-y-auto">
            {capabilityList}
          </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Common right-click actions for any capability entry (chip or row). */
function capabilityMenuItems(
  capability: GrowthCapability,
  t: Translation,
  actions: {
    onOpen: (capability: GrowthCapability) => void;
    onEdit: (capability: GrowthCapability) => void;
    onReview: (capability: GrowthCapability) => void;
    onAddEvidence: (capability: GrowthCapability) => void;
    onNewTask: (capability: GrowthCapability) => void;
    onDelete: (capability: GrowthCapability) => void;
  },
): MenuItem[] {
  return [
    {
      label: t["growth.openCapability"],
      icon: <Eye size={14} />,
      onClick: () => actions.onOpen(capability),
    },
    { label: "", separator: true },
    {
      label: t["growth.editCapability"],
      icon: <Pencil size={14} />,
      onClick: () => actions.onEdit(capability),
    },
    {
      label: t["growth.review"],
      icon: <Gauge size={14} />,
      onClick: () => actions.onReview(capability),
    },
    {
      label: t["growth.addEvidence"],
      icon: <FilePlus2 size={14} />,
      onClick: () => actions.onAddEvidence(capability),
    },
    {
      label: t["growth.tasks.new"],
      icon: <ListPlus size={14} />,
      onClick: () => actions.onNewTask(capability),
    },
    { label: "", separator: true },
    {
      label: t["menu.delete"],
      icon: <Trash2 size={14} />,
      danger: true,
      onClick: () => actions.onDelete(capability),
    },
  ];
}

/**
 * Fixed label lane for one domain group in the overview's chip cloud: colour
 * dot + name on the first line, weight and visible capability count below.
 * It deliberately has no click target or chevron — the lane and the divider
 * separate domains instead of collapsing them.
 */
function DomainGroupLabel({
  name,
  count,
  weight,
  color,
}: {
  name: string;
  count: number;
  weight: number;
  color: PaletteColor;
}) {
  return (
    <span className="flex w-20 flex-shrink-0 flex-col gap-0.5 pt-0.5 xl:w-28">
      <span className="flex min-w-0 items-center gap-1.5">
        <span
          aria-hidden
          className="h-1.5 w-1.5 flex-shrink-0 rounded-full"
          style={{ backgroundColor: color.bar }}
        />
        <span className="min-w-0 truncate text-caption font-medium text-muted" title={name}>
          {name}
        </span>
      </span>
      <span className="pl-3 text-meta tabular-nums text-faint">
        {Math.round(weight * 100)}% · {count}
      </span>
    </span>
  );
}

/**
 * Capability chip for the overview cloud. The whole chip carries the grade
 * style (SSS = black + rainbow border; C–SS = grade tint / border), and the
 * grade letter sits inline at the end instead of a nested badge. Status stays
 * in the material: inner dotted ring = observing, hatch = archived, amber
 * bottom inset = stale. Right-click keeps the delete affordance.
 */
function CapabilityChip({
  capability,
  onOpen,
  menuItems,
}: {
  capability: GrowthCapability;
  onOpen: (capability: GrowthCapability) => void;
  menuItems: MenuItem[];
}) {
  const { t } = useT();
  const { onContextMenu } = useContextMenu();
  const display = capabilityDisplay(capability);
  const grade = levelGrade(capability.level);
  const palette = gradeColor(grade);
  const levelName = t[LEVEL_NAME_KEYS[levelIndex(capability.level)]];
  const target =
    capability.targetLevel === null
      ? null
      : `${t["growth.target"]} ${levelGrade(capability.targetLevel)}`;
  const status =
    capability.status === "observe"
      ? t["growth.status.observe"]
      : capability.status === "archived"
        ? t["growth.status.archived"]
        : null;
  const title = [
    capability.name,
    `${grade} ${levelName}`,
    target,
    status,
    display.stale && capability.status !== "archived" ? t["growth.staleShort"] : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const isArchived = capability.status === "archived";
  const isObserve = capability.status === "observe";
  const showStale = display.stale && !isArchived;
  const isSSS = grade === "SSS";
  const staleBorder = "rgb(var(--warning) / 0.85)";
  const chipStyle: CSSProperties = isSSS
    ? {
        backgroundColor: SSS_FILL,
        backgroundImage: [
          showStale ? `linear-gradient(${staleBorder}, ${staleBorder})` : null,
          `linear-gradient(${SSS_FILL}, ${SSS_FILL})`,
          SSS_RAINBOW_CONIC,
        ]
          .filter(Boolean)
          .join(", "),
        backgroundClip: showStale
          ? "border-box, padding-box, border-box"
          : "padding-box, border-box",
        backgroundOrigin: "border-box",
        backgroundSize: showStale ? "100% 1.5px, auto, auto" : undefined,
        backgroundPosition: showStale ? "0 100%, 0 0, 0 0" : undefined,
        backgroundRepeat: showStale ? "no-repeat, no-repeat, no-repeat" : undefined,
        borderColor: "transparent",
        borderWidth: 1.5,
        borderStyle: "solid",
        color: SSS_LETTER,
      }
    : {
        backgroundColor: palette.bg,
        borderColor: `color-mix(in srgb, ${palette.name} 42%, transparent)`,
        // Without a stale marker the bottom edge must match the other three
        // sides exactly; only stale chips get the amber bottom border.
        borderBottomColor: showStale
          ? staleBorder
          : `color-mix(in srgb, ${palette.name} 42%, transparent)`,
        borderWidth: 1.5,
        color: "rgb(var(--c-primary))",
      };

  return (
    <button
      type="button"
      onClick={() => onOpen(capability)}
      onContextMenu={(event) => onContextMenu(event, menuItems)}
      title={title}
      aria-label={title}
      style={chipStyle}
      className={`relative inline-flex h-6 max-w-full min-w-0 items-center gap-1.5 overflow-hidden rounded-chip border px-2 text-caption transition-[filter,box-shadow] hover:brightness-105 ${
        isArchived ? "saturate-50 opacity-65" : isObserve ? "saturate-50 opacity-80" : ""
      }`}
    >
      {isArchived && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "repeating-linear-gradient(135deg, rgb(var(--c-strong) / 0.16) 0 1px, transparent 1px 6px)",
          }}
        />
      )}
      <span className="relative z-10 flex min-w-0 items-center gap-1.5">
        <span className="min-w-0 truncate">{capability.name}</span>
        <span
          className="flex-shrink-0"
          style={{
            color: isSSS ? SSS_LETTER : palette.name,
            fontFamily: GRADE_MARK_FONT_FAMILY,
            fontWeight: GRADE_MARK_FONT_WEIGHT,
            letterSpacing: GRADE_MARK_TRACKING,
          }}
        >
          {grade}
        </span>
      </span>
    </button>
  );
}

function CapabilityRow({
  capability,
  compact = false,
  onOpen,
  menuItems,
}: {
  capability: GrowthCapability;
  /** Narrow column: drop the badges and the target-gap column. */
  compact?: boolean;
  onOpen: (capability: GrowthCapability) => void;
  /** Actions live in the context menu; the row stays the click target. */
  menuItems: MenuItem[];
}) {
  const { t } = useT();
  const display = capabilityDisplay(capability);
  const gap = capabilityGap(capability);
  const inactiveOpacity =
    capability.status === "archived" ? "opacity-70" : capability.status === "observe" ? "opacity-90" : "";

  return (
    <ItemRow
      onPrimaryClick={() => onOpen(capability)}
      menuItems={menuItems}
      className={inactiveOpacity}
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-body text-primary">{capability.name}</span>
          {capability.status !== "active" && <StatusBadge value={capability.status} />}
          {display.stale && capability.status !== "archived" && (
            <span
              className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-warning"
              title={t["growth.staleShort"]}
              aria-label={t["growth.staleShort"]}
            />
          )}
        </span>
      }
      trailing={
        !compact ? (
          <span className="hidden items-center gap-1 sm:flex">
            <HalfLifeBadge value={capability.halfLife} />
            <PortabilityBadge value={capability.portability} />
          </span>
        ) : undefined
      }
      meta={
        <span className="flex flex-shrink-0 items-center gap-2">
          <span className={`flex items-center gap-1.5 ${compact ? "w-[5.5rem]" : "w-28"}`}>
            <span className="min-w-0 flex-1">
              <GrowthLevelBar
                level={capability.level}
                targetLevel={capability.targetLevel}
              />
            </span>
          </span>
          {!compact && (
            <span className="w-12 text-right text-caption tabular-nums text-secondary">
              {gap === null ? "—" : gap > 0 ? `+${gap}` : String(gap)}
            </span>
          )}
        </span>
      }
    />
  );
}

