import { useMemo } from "react";
import { useT } from "../../i18n";
import { LEVEL_GRADES, capabilityDisplay, domainRadarAxes, levelScore } from "../../lib/growth";
import { tagColor, type TagColorKey } from "../../lib/colors";
import Button from "../Button";
import GrowthGradeMark from "./GrowthGradeMark";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import { LEVEL_HINT_KEYS, LEVEL_NAME_KEYS } from "./labels";
import GrowthSectionHeading from "./GrowthSectionHeading";
import GrowthRadar from "./GrowthRadar";

interface Props {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  domain?: GrowthDomain;
  onOpen: (capability: GrowthCapability) => void;
  onOverview: () => void;
}

export default function GrowthDomainDistribution({ domains, capabilities, domain, onOpen, onOverview }: Props) {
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
    <section className="growth-card-in flex min-w-0 flex-col grow shrink-0">
      <GrowthSectionHeading title={domain ? t["growth.domainRadar.title"] : t["growth.overview.domains"]}>
        <Button variant="ghost" size="xs" className={domain ? undefined : "invisible"} onClick={onOverview}>
          {t["growth.view.overview"]}
        </Button>
      </GrowthSectionHeading>
      {/* The section fills its column; `my-auto` centers the radar + legend group
          when there is spare height and collapses to 0 when the content is
          taller (safe for short windows, unlike justify-center). The radar
          keeps its natural square and the legend sits directly underneath, so
          neither floats in its own flexible box. */}
      <div className="my-auto">
        <div className="mx-auto aspect-square w-full max-w-[436px]">
          {domain && axes.length < 3 ? (
            <p className="grid h-full place-items-center text-center text-caption text-muted">
              {t["growth.domainRadar.needThree"]}
            </p>
          ) : (
              <GrowthRadar
                axes={axes}
                color={palette?.bar}
                chipColor={palette?.name}
                ariaLabel={domain?.name ?? t["growth.domains"]}
                onAxisClick={domain ? (id) => {
                  const target = capabilities.find((cap) => cap.id === id);
                  if (target) onOpen(target);
                } : undefined}
              />
          )}
        </div>
        <ul className="mx-auto mt-4 max-w-[560px] shrink-0 space-y-3">
          {LEVEL_GRADES.map((grade, index) => (
            <li key={grade} className="flex items-center gap-3 text-caption">
              {/* Grade letter with its name stacked underneath, so the
                  description gets the rest of the row without table rules. */}
              <span className="flex w-16 flex-shrink-0 flex-col items-center gap-0.5">
                <GrowthGradeMark level={index + 1} size="md" />
                <span className="whitespace-nowrap tabular-nums text-secondary">
                  {t[LEVEL_NAME_KEYS[index]]}
                </span>
              </span>
              <span className="min-w-0 leading-relaxed text-muted">{t[LEVEL_HINT_KEYS[index]]}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
