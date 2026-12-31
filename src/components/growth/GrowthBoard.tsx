import { menuSeparator } from "../../lib/menuGroups";
import { queryCapabilities } from "../../lib/objectViews";
import { useObjectActions } from "../../lib/useObjectActions";
import { useGrowthMilestone } from "../../lib/useGrowthMilestone";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, BookOpen, CornerUpLeft, FilePlus2, Flag, Gauge, ListPlus, Pencil, Plus, Settings2, Trash2,
} from "lucide-react";
import { usePageScroll } from "../../lib/workspace/usePageScroll";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import GrowthSectionHeading from "./GrowthSectionHeading";
import { seasonTitleStyle } from "../../lib/displayTitle";
import GrowthDomainDistribution, { GradeGuide } from "./GrowthDomainDistribution";
import { useGrowth } from "./GrowthProvider";
import Button from "../Button";
import { Relief } from "./GrowthRankProgress";
import { animateViewEntrance } from "../../lib/motion";
import { useT } from "../../i18n";
import type { Translation } from "../../i18n/zh";
import type { MenuItem } from "../ContextMenu";
import type { GrowthCapability, GrowthDomain, GrowthSeason } from "../../shared/models";
import { capabilityDisplay, levelGrade, levelIndex } from "../../lib/growth";
import GrowthGradeMark from "./GrowthGradeMark";
import { tagColor, type TagColorKey } from "../../lib/colors";
import { LEVEL_NAME_KEYS } from "./labels";

interface Props {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  season: GrowthSeason | null;
}

export default function GrowthBoard({ domains, capabilities, season }: Props) {
  const { t } = useT();
  const { recordMenu, records: { openCapability } } = useObjectActions();
  const {
    filterDomainId, setFilterDomainId, setDomainModalOpen, setCapabilityModal,
    setReviewTarget, setEvidenceTarget, setDeletingCapability, openNewTask, editChallenge, currentSeason,
  } = useGrowth();
  const [guide, setGuide] = useState(false);
  const map = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<number | "back" | null>(null);
  const domain = domains.find(item => item.id === filterDomainId);
  const { visible, domainGroups } = useMemo(
    () => queryCapabilities({ domains, capabilities }, filterDomainId),
    [domains, capabilities, filterDomainId],
  );
  const scroller = useRef<HTMLDivElement>(null);
  usePageScroll(scroller, `capabilities:${filterDomainId}`);
  const selectDomain = (id: number | null) => {
    pendingFocus.current = id === null ? filterDomainId : "back";
    setFilterDomainId(id);
  };
  // Restore focus only for navigation within this map, never on a workspace refresh.
  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (target === null) return;
    pendingFocus.current = null;
    const chart = map.current;
    if (!chart) return;
    const button = target === "back" ? back.current
      : chart.querySelector<HTMLButtonElement>(`[data-peak="${target}"]`) ?? chart.querySelector("button");
    button?.focus();
    return animateViewEntrance(chart, target === "back" ? 8 : -8, 0);
  }, [filterDomainId]);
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
        title={domain ? (
          <Button ref={back} variant="plain" size="xs" className="group max-w-full !gap-2 !p-0.5 align-middle"
            title={t["growth.board.back"]} aria-label={`${domain.name} · ${t["growth.board.back"]}`}
            onClick={() => selectDomain(null)}>
            <span className="truncate text-section font-semibold tracking-[0.04em]"
              style={{ color: tagColor(domain.theme as TagColorKey).name }}>
              {domain.name}
            </span>
            <CornerUpLeft aria-hidden size={15} className="shrink-0 motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5" />
          </Button>
        ) : t["growth.board.register"]}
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
      <div ref={map}>
        {visible.length > 0 ? (
          <GrowthDomainDistribution
            domains={domains}
            capabilities={visible}
            domain={domain}
            onDomain={selectDomain}
            onOpen={openCapability}
          />
        ) : (
          <div className="flex min-h-[180px] flex-col">
            <EmptyState size="module" fill
              icon={(
                <svg aria-hidden viewBox="0 0 440 164"
                  className="h-20 max-w-full text-tertiary [[data-decoration=off]_&]:hidden forced-colors:hidden">
                  <Relief />
                </svg>
              )}
              cta={{ label: t["growth.newCapability"], onClick: onNew, icon: <Plus size={14} /> }}
            />
          </div>
        )}
      </div>
      <div ref={scroller} className="mt-4 max-h-[min(52vh,520px)] space-y-4 overflow-y-auto empty:hidden [scrollbar-gutter:stable]">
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
