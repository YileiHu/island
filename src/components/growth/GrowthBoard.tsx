import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { makeGrowthTab } from "../../lib/workspace/types";
import { useGrowthMilestone } from "../../lib/useGrowthMilestone";
import { useEffect, useMemo, useState } from "react";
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
import { useElementSize } from "../useElementSize";
import ChipTabs from "../ChipTabs";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import GrowthSectionHeading from "./GrowthSectionHeading";
import { useToolbarContribution } from "../toolbar/ToolbarProvider";
import GrowthEmptyGuide from "./GrowthEmptyGuide";
import GrowthDomainDistribution from "./GrowthDomainDistribution";
import Button from "../Button";
import SegmentedToggle from "../SegmentedToggle";
import { useT } from "../../i18n";
import type { Translation } from "../../i18n/zh";
import type { MenuItem } from "../ContextMenu";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import {
  capabilityDisplay,
  levelGrade,
  levelIndex,
} from "../../lib/growth";
import GrowthGradeMark from "./GrowthGradeMark";
import { tagColor, type TagColorKey } from "../../lib/colors";
import { LEVEL_NAME_KEYS } from "./labels";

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
type CapabilityLens = "all" | "season";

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
  const splitMenu = useSplitMenu();
  const [boardRef, { width }] = useElementSize<HTMLDivElement>();
  const wide = width >= 860;
  const overview = filterDomainId === null;
  const [listRef, { width: listWidth }] = useElementSize<HTMLDivElement>();
  // The header and ItemRow metadata use the same tracks, including after a resize.
  const columns = listWidth < 360
    ? "grid grid-cols-[3rem_3rem] items-center text-center text-caption"
    : "grid grid-cols-[4rem_4rem] items-center text-center text-caption";
  const [lens, setLens] = useState<CapabilityLens>("all");
  const menuActions = {
    splitMenu,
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
  // the full domain shape.
  const visible = useMemo(
    () =>
      capabilities.filter((cap) => {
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


  // Weights are relative and need not sum to 1 (the domain modal says so), so
  // the allocation bar normalizes them instead of clipping the tail.
  const weightTotal = useMemo(
    () => domains.reduce((total, domain) => total + domain.weight, 0) || 1,
    [domains],
  );
  const capabilityToolbar = useMemo(
    () => ({
      subtitle: (
        <span className="flex items-center gap-2 text-caption tabular-nums text-tertiary">
          <span>{t["growth.capabilityCount"].replace("{count}", String(visible.length))}</span>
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
          ]}
          onChange={setLens}
        />
      ),
    }),
    [t, visible.length, lens, seasonCapabilityIds],
  );
  useToolbarContribution("growth:capability-actions", capabilityToolbar);

  // Compute before the empty state so adding the first capability keeps hook order stable.
  const domainGroups = useMemo(
    () =>
      shownDomains
        .map((domain) => ({
          domain,
          rows: visible.filter((cap) => cap.domainId === domain.id).sort((a, b) => b.level - a.level),
        }))
        .filter((group) => group.rows.length > 0),
    [shownDomains, visible],
  );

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

  const capabilityList = (
    <section className={`flex min-h-0 min-w-0 flex-col ${wide ? "flex-1" : "shrink-0"}`}>
      <div className={wide ? "shrink-0 overflow-hidden pr-2 [scrollbar-gutter:stable]" : "shrink-0"}>
        <GrowthSectionHeading title={t["growth.view.capabilities"]}>
          <span className={`${columns} mr-2.5 text-tertiary`}>
            <span>{t["growth.board.current"]}</span>
            <span>{t["growth.target"]}</span>
          </span>
        </GrowthSectionHeading>
      </div>
      <div
        ref={listRef}
        className={`motion-stagger space-y-4 ${wide ? "min-h-0 flex-1 overflow-y-auto pb-3 pr-2 [scrollbar-gutter:stable]" : ""}`}
      >
        {visible.length === 0 ? (
          <EmptyState
            size="card"
            text={
              lens === "season"
                  ? t["growth.emptySeasonView"]
                  : t["growth.emptyCapabilities"]
            }
          />
        ) : (
          domainGroups.map(({ domain, rows }) => (
            <div key={domain.id}>
              <h3 className="flex min-w-0 items-center gap-2 pb-1.5 pl-1 text-control font-semibold text-secondary">
                <span
                  aria-hidden
                  className="size-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: tagColor(domain.theme as TagColorKey).bar }}
                />
                <span className="truncate" title={domain.name}>{domain.name}</span>
                <span className="text-caption font-normal tabular-nums text-tertiary">{rows.length}</span>
              </h3>
              <ul
                aria-label={domain.name}
                className="min-w-0 rounded-control p-0.5 ring-1 ring-inset ring-tint/[0.06]"
                style={{ backgroundColor: "var(--c-card)" }}
              >
                {rows.map((cap) => (
                  <li key={cap.id} className="rounded-control even:bg-hover/30">
                    <CapabilityRow
                      capability={cap}
                      columns={columns}
                      onOpen={onOpen}
                      menuItems={capabilityMenuItems(cap, t, menuActions)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </section>
  );

  return (
    <div ref={boardRef} className={`mx-auto flex h-full w-full max-w-screen-2xl flex-col gap-6 px-[clamp(16px,2.5%,36px)] py-5 [scrollbar-gutter:stable] ${wide ? "overflow-hidden" : "overflow-y-auto"}`}>
      <div className="shrink-0 space-y-3">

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
          className="flex h-1 w-full overflow-hidden rounded-chip bg-elevated/50"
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

      <div className={`flex ${wide ? "min-h-0 flex-1" : "shrink-0 flex-col-reverse"} ${wide ? "gap-[clamp(32px,4%,64px)]" : "gap-6"}`}>
        <div className={`flex min-w-0 flex-col ${wide ? "min-h-0 w-[clamp(320px,39%,520px)] shrink-0 overflow-y-auto" : ""}`}>
          <GrowthDomainDistribution
            domains={domains}
            capabilities={capabilities}
            domain={overview ? undefined : shownDomains[0]}
            onOpen={onOpen}
            onOverview={() => onFilterDomain(null)}
          />
        </div>
        {!wide && <div aria-hidden className="mx-3 h-px shrink-0 bg-strong/60" />}
        {capabilityList}
      </div>
    </div>
  );
}

/** Common right-click actions for any capability row. */
function capabilityMenuItems(
  capability: GrowthCapability,
  t: Translation,
  actions: {
    splitMenu: ReturnType<typeof useSplitMenu>;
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
    ...actions.splitMenu(makeGrowthTab("capability", capability.id, capability.createdAt, capability.name)),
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

function CapabilityRow({
  capability,
  columns,
  onOpen,
  menuItems,
}: {
  capability: GrowthCapability;
  columns: string;
  onOpen: (capability: GrowthCapability) => void;
  menuItems: MenuItem[];
}) {
  const { t } = useT();
  const gradeRef = useGrowthMilestone(capability.id, capability.level);
  const stale = capabilityDisplay(capability).stale;
  const target = capability.targetLevel === null ? null : levelGrade(capability.targetLevel);
  const tooltip = [
    capability.name,
    `${levelGrade(capability.level)} ${t[LEVEL_NAME_KEYS[levelIndex(capability.level)]]}`,
    `${t["growth.target"]} ${target ?? t["growth.targetNone"]}`,
    stale && t["growth.staleShort"],
  ].filter(Boolean).join(" · ");
  const grade = (
    <span ref={gradeRef} className="inline-flex justify-self-center">
      <GrowthGradeMark level={capability.level} size="md" />
    </span>
  );

  return (
    <ItemRow
      onPrimaryClick={() => onOpen(capability)}
      tooltip={tooltip}
      aria-label={tooltip}
      menuItems={menuItems}
      title={<span className="inline-flex max-w-full items-center gap-2">
        <span className="truncate font-medium">{capability.name}</span>
        {stale && <span className="size-1.5 shrink-0 rounded-full bg-warning" title={t["growth.staleShort"]} />}
      </span>}
      meta={(
        <span className={columns}>
          {grade}
          <span className={target ? "font-medium text-secondary" : "text-faint"}>{target ?? "—"}</span>
        </span>
      )}
    />
  );
}
