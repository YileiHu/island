import { useMemo } from "react";
import { useT } from "../../i18n";
import { LEVEL_GRADES, capabilityDisplay, domainRadarAxes, levelScore } from "../../lib/growth";
import { tagColor, type TagColorKey } from "../../lib/colors";
import GrowthGradeMark, { quietGrade } from "./GrowthGradeMark";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import { LEVEL_HINT_KEYS, LEVEL_NAME_KEYS } from "./labels";
import GrowthSectionHeading from "./GrowthSectionHeading";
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
    <section className="motion-fade flex min-w-0 grow shrink-0 flex-col">
      <GrowthSectionHeading title={domain?.name ?? t["growth.overview.domains"]} />
      <div className="m-auto w-full max-w-[480px]">
        <div className="w-full">
          {axes.length < 3 ? (
            <EmptyState size="card" text={domain ? t["growth.domainRadar.needThree"] : t["growth.board.needDomains"]} />
          ) : (
            <div className="aspect-square">
              <GrowthRadar
                stableRadius
                axes={axes}
                replayKey={domain?.id ?? "domains"}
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
      </div>
      <section className="mb-auto mt-4">
        <GrowthSectionHeading title={t["growth.board.grades"]} />
        <ol className="grid grid-cols-[max-content_max-content_minmax(0,1fr)] gap-2 pl-4 text-caption leading-normal">
          {LEVEL_GRADES.map((grade, index) => (
            <li key={grade} className="col-span-full grid grid-cols-subgrid items-baseline">
              <GrowthGradeMark level={index + 1} className={quietGrade} />
              <span className="font-medium text-secondary" style={{ fontFamily: DISPLAY_TITLE_FONT_FAMILY }}>
                {t[LEVEL_NAME_KEYS[index]]}
              </span>
              <p className="text-tertiary [text-wrap:pretty]">{t[LEVEL_HINT_KEYS[index]]}</p>
            </li>
          ))}
        </ol>
      </section>
    </section>
  );
}
