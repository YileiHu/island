import { useMemo } from "react";
import { useT } from "../../i18n";
import { LEVEL_GRADES, capabilityDisplay, domainRadarAxes, levelScore } from "../../lib/growth";
import { tagColor, type TagColorKey } from "../../lib/colors";
import GrowthGradeMark, { quietGrade } from "./GrowthGradeMark";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import { LEVEL_HINT_KEYS, LEVEL_NAME_KEYS } from "./labels";
import CapabilityHeading from "./CapabilityHeading";
import EmptyState from "../EmptyState";
import { DISPLAY_TITLE_FONT_FAMILY } from "../../lib/displayTitle";
import GrowthRadar from "./GrowthRadar";

interface Props {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  domain?: GrowthDomain;
  onOpen: (capability: GrowthCapability) => void;
}

export default function GrowthDomainDistribution({ domains, capabilities, domain, onOpen }: Props) {
  const { t } = useT();
  const palette = domain ? tagColor(domain.theme as TagColorKey) : undefined;
  // List filters never narrow the radar.
  const axes = useMemo(() => {
    if (!domain) return domainRadarAxes(domains, capabilities);
    return capabilities.filter((cap) => cap.domainId === domain.id).slice(0, 10).map((cap) => ({
      id: cap.id,
      label: cap.name,
      score: capabilityDisplay(cap).score,
      targetScore: cap.targetLevel === null ? null : levelScore(cap.targetLevel),
    }));
  }, [domains, capabilities, domain]);

  return (
    <section className="growth-card-in min-w-0 shrink-0">
      <CapabilityHeading title={domain?.name ?? t["growth.overview.domains"]} />
      <div className="mx-auto max-w-[480px]">
        <div className="w-full">
          {axes.length < 3 ? (
            <EmptyState size="card" text={domain ? t["growth.domainRadar.needThree"] : t["growth.board.needDomains"]} />
          ) : (
            <div className="aspect-square">
              <GrowthRadar
                stableRadius
                axes={axes}
                color={palette?.bar}
                chipColor={palette?.name}
                ariaLabel={domain?.name ?? t["growth.domains"]}
                onAxisClick={domain ? (id) => {
                  const target = capabilities.find((cap) => cap.id === id);
                  if (target) onOpen(target);
                } : undefined}
              />
            </div>
          )}
        </div>
        <h3 className="mt-3 text-center text-caption font-medium tracking-widest text-tertiary" style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}>
          {t["growth.board.grades"]}
        </h3>
        <ol className="mx-auto mt-2 max-w-md space-y-2 text-caption leading-relaxed">
          {LEVEL_GRADES.map((grade, index) => (
            <li key={grade} className="grid grid-cols-[2rem_minmax(0,1fr)] items-baseline gap-2">
              <GrowthGradeMark level={index + 1} className={`${quietGrade} justify-self-center`} />
              <p className="text-tertiary [text-wrap:pretty]">
                <span className="mr-2 font-medium text-secondary" style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}>
                  {t[LEVEL_NAME_KEYS[index]]}
                </span>
                {t[LEVEL_HINT_KEYS[index]]}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
