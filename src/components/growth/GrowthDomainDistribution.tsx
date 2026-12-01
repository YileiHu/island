import { useMemo } from "react";
import { useT } from "../../i18n";
import { LEVEL_GRADES, domainRadarAxes } from "../../lib/growth";
import GrowthGradeMark from "./GrowthGradeMark";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import { LEVEL_HINT_KEYS, LEVEL_NAME_KEYS } from "./labels";
import SectionCard from "../SectionCard";
import GrowthRadar from "./GrowthRadar";

interface Props {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
}

/** All-domain radar card moved from the removed home overview. */
export default function GrowthDomainDistribution({ domains, capabilities }: Props) {
  const { t } = useT();
  const axes = useMemo(
    () => domainRadarAxes(domains, capabilities),
    [domains, capabilities],
  );

  return (
    <SectionCard
      className="growth-card-in flex min-w-0 flex-col lg:flex-grow lg:flex-shrink-0"
      title={t["growth.overview.domains"]}
      bodyClassName="flex flex-1 flex-col p-3"
    >
      {/* The card fills its column; `my-auto` centers the radar + legend group
          when there is spare height and collapses to 0 when the content is
          taller (safe for short windows, unlike justify-center). The radar
          keeps its natural square and the legend sits directly underneath, so
          neither floats in its own flexible box. */}
      <div className="my-auto">
        <div className="mx-auto aspect-square w-full max-w-[520px] flex-shrink-0">
          <GrowthRadar axes={axes} ariaLabel={t["growth.domains"]} />
        </div>
        <ul className="mt-4 flex-shrink-0 space-y-2">
          {LEVEL_GRADES.map((grade, index) => (
            <li key={grade} className="flex items-center gap-3 text-caption">
              {/* Grade letter with its name stacked underneath, so the
                  description gets the rest of the row without table rules. */}
              <span className="flex w-20 flex-shrink-0 flex-col items-center gap-0.5">
                <GrowthGradeMark level={index + 1} size="md" />
                <span className="whitespace-nowrap text-secondary">
                  {t[LEVEL_NAME_KEYS[index]]}
                </span>
              </span>
              <span className="min-w-0 text-faint">{t[LEVEL_HINT_KEYS[index]]}</span>
            </li>
          ))}
        </ul>
      </div>
    </SectionCard>
  );
}
