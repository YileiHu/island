import { menuSeparator } from "../../lib/menuGroups";
import { queryCapabilities, seasonCapabilities } from "../../lib/objectViews";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { useObjectActions } from "../../lib/useObjectActions";
import { useGrowthMilestone } from "../../lib/useGrowthMilestone";
import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, BookOpen, Compass, FilePlus2, Flag, Gauge, ListPlus, Pencil, Plus, Settings2, Trash2,
} from "lucide-react";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import GrowthSectionHeading from "./GrowthSectionHeading";
import { seasonTitleStyle } from "../../lib/displayTitle";
import GrowthDomainDistribution, { GradeGuide } from "./GrowthDomainDistribution";
import { useGrowth } from "./GrowthProvider";
import Button from "../Button";
import SelectButton from "../SelectButton";
import ChipTabs from "../ChipTabs";
import { useT } from "../../i18n";
import type { Translation } from "../../i18n/zh";
import type { MenuItem } from "../ContextMenu";
import type { GrowthCapability, GrowthChallenge, GrowthDomain, GrowthSeason } from "../../shared/models";
import { capabilityDisplay, levelGrade, levelIndex } from "../../lib/growth";
import GrowthGradeMark from "./GrowthGradeMark";
import { tagColor, type TagColorKey } from "../../lib/colors";
import { LEVEL_NAME_KEYS } from "./labels";

interface Props {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  challenges: GrowthChallenge[];
  season: GrowthSeason | null;
}

export default function GrowthBoard({ domains, capabilities, challenges, season }: Props) {
  const { t } = useT();
  const { recordMenu, records: { openCapability } } = useObjectActions();
  const {
    filterDomainId, setFilterDomainId, setDomainModalOpen, setCapabilityModal,
    setReviewTarget, setEvidenceTarget, setDeletingCapability, openNewTask, editChallenge, currentSeason,
  } = useGrowth();
  const { state: { filters }, updateFilters } = useWorkspace();
  const [guide, setGuide] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const domain = domains.find(item => item.id === filterDomainId);
  const lens = season ? filters.lens : "all";
  // Historical seasons select their own links. The grades are always live.
  const { visible, domainGroups } = useMemo(() => queryCapabilities(
    { domains, capabilities }, filterDomainId,
    lens === "season" ? seasonCapabilities(challenges, season?.id) : null,
  ), [domains, capabilities, challenges, filterDomainId, lens, season]);
  const scroller = useRef<HTMLDivElement>(null);
  usePageScroll(scroller, `capabilities:${filterDomainId}:${lens === "season" ? season?.uid : "all"}`);
  const selectDomain = (id: number | null) => {
    // The clicked peak or return arrow is about to unmount.
    controls.current?.focus({ preventScroll: true });
    setFilterDomainId(id);
  };
  const onNew = () => setCapabilityModal({ open: true, capability: null });
  const menuActions = {
    recordMenu,
    onEdit: (capability: GrowthCapability) => setCapabilityModal({ open: true, capability }),
    onReview: setReviewTarget,
    onAddEvidence: setEvidenceTarget,
    onNewTask: (capability: GrowthCapability) => openNewTask({ capabilityId: capability.id }),
    onNewChallenge: season && currentSeason?.id === season.id
      ? (capability: GrowthCapability) => editChallenge(null, capability.id) : undefined,
    onDelete: setDeletingCapability,
  };

  return (
    <>
      <GrowthSectionHeading
        title={t["growth.board.register"]}
        add={{ label: t["growth.newCapability"], onClick: onNew }}
      >
        {capabilities.length > 0 && season && season.id !== currentSeason?.id && (
          <span className="text-caption text-tertiary">{t["growth.board.live"]}</span>
        )}
        {capabilities.length > 0 && (
          <Button variant="ghost" size="icon-xs" title={t["growth.board.grades"]}
            active={guide} aria-expanded={guide} onClick={() => setGuide(!guide)}>
            <BookOpen size={15} />
          </Button>
        )}
        <Button variant="ghost" size="icon-xs" title={t["growth.editDomains"]} onClick={() => setDomainModalOpen(true)}>
          <Settings2 size={15} />
        </Button>
      </GrowthSectionHeading>

      {guide && capabilities.length > 0 && <GradeGuide />}
      {capabilities.length === 0 ? (
        <div className="flex min-h-56 flex-col">
          <EmptyState size="module" fill
            icon={<Compass size={44} strokeWidth={1.1} className="text-[var(--accent-2-text)]" />}
            description={t["growth.guide.boardHint"]}
            cta={{ label: t["growth.newCapability"], onClick: onNew, icon: <Plus size={14} /> }}
          />
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div ref={controls} tabIndex={-1} className="flex min-w-0 flex-[1_1_8rem] items-center gap-1 rounded-control focus-visible:outline-accent">
              {domain && (
                <Button variant="ghost" size="icon-xs" title={t["growth.view.overview"]} onClick={() => selectDomain(null)}>
                  <ArrowLeft size={14} />
                </Button>
              )}
              <SelectButton
                className="min-w-0 flex-1"
                variant="pill"
                keyboard
                value={domain ? String(domain.id) : ""}
                emptyLabel={t["growth.view.overview"]}
                ariaLabel={t["growth.domains"]}
                onChange={value => setFilterDomainId(value ? Number(value) : null)}
                options={domains.map(item => ({
                  value: String(item.id),
                  label: `${item.name} · ${Math.round(item.weight * 100)}%`,
                  icon: <span className="size-1.5 rotate-45" style={{ backgroundColor: tagColor(item.theme as TagColorKey).bar }} />,
                }))}
              />
            </div>
            {season && (
              <ChipTabs<"season">
                className="w-44 max-w-full"
                ariaLabel={t["growth.capabilityScope"]}
                allLabel={t["growth.clearViewAll"]}
                value={lens === "all" ? null : lens}
                items={[{ key: "season", label: t["growth.seasonView"] }]}
                onChange={key => updateFilters({ lens: key ?? "all" })}
              />
            )}
          </div>
          {visible.length > 0 && (
            <GrowthDomainDistribution
              domains={domains}
              capabilities={visible}
              domain={domain}
              onDomain={selectDomain}
              onOpen={openCapability}
            />
          )}
          <div ref={scroller} className="mt-4 max-h-[min(52vh,520px)] space-y-4 overflow-y-auto [scrollbar-gutter:stable]">
            {visible.length === 0 && (
              <EmptyState size="card" text={lens === "season" ? t["growth.emptySeasonView"] : t["growth.emptyCapabilities"]} />
            )}
            {domainGroups.map(({ domain: group, rows }) => (
              <section key={group.id}>
                {!domain && (
                  <h3 className="flex min-w-0 items-center gap-2 pb-1 pl-2 text-control font-semibold text-secondary">
                    <span aria-hidden className="size-1.5 shrink-0 rotate-45"
                      style={{ backgroundColor: tagColor(group.theme as TagColorKey).bar }} />
                    <span className="truncate" style={seasonTitleStyle} data-tooltip={group.name}>{group.name}</span>
                    <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-[var(--stroke-default)] to-transparent" />
                  </h3>
                )}
                <ul aria-label={group.name}>
                  {rows.map(cap => (
                    <li key={cap.id}>
                      <CapabilityRow capability={cap} onOpen={openCapability}
                        menuItems={capabilityMenuItems(cap, t, menuActions)} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/** Common right-click actions for any capability row. */
function capabilityMenuItems(
  capability: GrowthCapability,
  t: Translation,
  actions: {
    recordMenu: ReturnType<typeof useObjectActions>["recordMenu"];
    onEdit: (capability: GrowthCapability) => void;
    onReview: (capability: GrowthCapability) => void;
    onAddEvidence: (capability: GrowthCapability) => void;
    onNewTask: (capability: GrowthCapability) => void;
    onNewChallenge?: (capability: GrowthCapability) => void;
    onDelete: (capability: GrowthCapability) => void;
  },
): MenuItem[] {
  return actions.recordMenu("capability", capability, [
    {
      label: t["menu.edit"],
      icon: <Pencil size={14} />,
      onClick: () => actions.onEdit(capability),
    },
    {
      label: t["growth.review"],
      icon: <Gauge size={14} />,
      onClick: () => actions.onReview(capability),
    },
    menuSeparator,
    {
      label: t["growth.addEvidence"],
      icon: <FilePlus2 size={14} />,
      onClick: () => actions.onAddEvidence(capability),
    },
    ...(actions.onNewChallenge ? [{
      label: t["growth.newChallenge"],
      icon: <Flag size={14} />,
      onClick: () => actions.onNewChallenge?.(capability),
    }] : []),
    {
      label: t["growth.tasks.new"],
      icon: <ListPlus size={14} />,
      onClick: () => actions.onNewTask(capability),
    },
  ], {
    label: t["menu.delete"],
    icon: <Trash2 size={14} />,
    danger: true,
    onClick: () => actions.onDelete(capability),
  });
}

function CapabilityRow({
  capability,
  onOpen,
  menuItems,
}: {
  capability: GrowthCapability;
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
      <GrowthGradeMark level={capability.level} variant="chip" />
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
        {stale && <span className="size-1.5 shrink-0 rounded-full bg-warning" data-tooltip={t["growth.staleShort"]} />}
      </span>}
      meta={(
        <span className="inline-flex shrink-0 items-center gap-1.5">
          {grade}
          {capability.targetLevel !== null && (
            <>
              <ArrowRight aria-hidden size={12} className="text-muted" />
              <GrowthGradeMark level={capability.targetLevel} title={t["growth.target"]} />
            </>
          )}
        </span>
      )}
    />
  );
}
