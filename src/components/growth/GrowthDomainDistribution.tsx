import { useId, useMemo } from "react";
import { useT } from "../../i18n";
import { LEVEL_GRADES, capabilityDisplay, domainRadarAxes, levelGrade, levelScore, scoreLevel } from "../../lib/growth";
import { tagColor, type TagColorKey } from "../../lib/colors";
import { useAnimatedValues } from "../../lib/useAnimatedValues";
import GrowthGradeMark, { quietGrade } from "./GrowthGradeMark";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import { LEVEL_HINT_KEYS, LEVEL_NAME_KEYS } from "./labels";
import { DISPLAY_TITLE_FONT_FAMILY } from "../../lib/displayTitle";
import Button from "../Button";
import styles from "./ExpeditionBoard.module.css";

interface Props {
  domains: GrowthDomain[];
  capabilities: GrowthCapability[];
  domain?: GrowthDomain;
  onDomain: (id: number) => void;
  onOpen: (capability: GrowthCapability) => void;
}

interface Summit {
  id: number;
  label: string;
  score: number | null;
  color: string;
  count?: number;
  targetScore?: number | null;
}

const base = 144;
const height = (score: number) => base - score * 1.22;

// Every summit occupies one sampling interval. Neighbouring rock faces share
// a saddle, but the ridge stops at missing observations instead of inventing a grade.
function SurveyRange({ peaks, onSelect }: { peaks: Summit[]; onSelect: (id: number) => void }) {
  const { t } = useT();
  const hatch = useId();
  const scores = useAnimatedValues(peaks.map(peak => peak.score ?? 0), { initial: "target" });
  const ys = scores.map(height);
  const saddle = (i: number, j: number) => peaks[j]?.score == null ? base
    : Math.min(base, Math.max(ys[i], ys[j]) + 12);
  return (
    <div className={styles.survey}>
      <div className="relative mx-auto" style={{ minWidth: peaks.length * 42, maxWidth: peaks.length * 120 }}>
        <svg viewBox={`0 0 ${peaks.length * 50} 150`} preserveAspectRatio="none"
          aria-hidden className="block h-[150px] w-full">
          <defs>
            <pattern id={hatch} width="5" height="6" patternUnits="userSpaceOnUse">
              <path d="M0 0 5 6M0 3 2.5 6M2.5 0 5 3" stroke="var(--stock)" strokeWidth=".65" />
            </pattern>
          </defs>
          {LEVEL_GRADES.map((grade, i) => (
            <path key={grade} d={`M0 ${height(levelScore(i + 1))}h${peaks.length * 50}`}
              stroke="currentColor" strokeOpacity=".24" strokeDasharray="1 4" vectorEffect="non-scaling-stroke" />
          ))}
          {peaks.map(({ id, score, color, targetScore }, i) => {
            const y = ys[i];
            const left = saddle(i, i - 1);
            const right = saddle(i, i + 1);
            const shaded = `25 ${y} 32 ${y + (right - y) * .43} 36 ${y + (right - y) * .39} 43 ${y + (right - y) * .76} 50 ${right}`;
            const ridge = `M0 ${left} L9 ${left - (left - y) * .28} 13 ${left - (left - y) * .56} 16 ${left - (left - y) * .5} ${shaded}`;
            const face = `M${shaded} V${base}H20L27 ${y + (base - y) * .54} 23 ${y + (base - y) * .35}Z`;
            return (
              <g key={id} transform={`translate(${i * 50} 0)`} color={color}>
                {score != null && (
                  <>
                    <path d={`${ridge}V${base}H0Z`} fill="currentColor" opacity=".14" />
                    <path d={face} fill="currentColor" opacity=".23" />
                    <path d={face} fill={`url(#${hatch})`} opacity="calc(.58 * var(--grain))" />
                    <path d={ridge} fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke" />
                  </>
                )}
                {targetScore != null && (
                  <path d={`M3 ${height(targetScore)}h11m22 0h11`} stroke="var(--accent-2-text)" strokeWidth="2" strokeDasharray="4 2" />
                )}
              </g>
            );
          })}
          <path d={`M0 ${base}h${peaks.length * 50}`} stroke="currentColor" opacity=".32" />
        </svg>
        <div className="absolute inset-x-0 top-0 grid auto-cols-fr grid-flow-col">
          {peaks.map((peak, i) => {
            const level = scoreLevel(peak.score);
            const target = scoreLevel(peak.targetScore ?? null);
            const label = [
              peak.label,
              peak.score === null || level === null ? t["growth.radar.noData"] : `${levelGrade(level)} · ${Math.round(peak.score)}`,
              target && `${t["growth.target"]} ${levelGrade(target)}`,
              peak.count !== undefined && `${peak.count} ${t["growth.unit.items"]}`,
            ].filter(Boolean).join(" · ");
            return (
              <Button key={peak.id} variant="plain" size="xs" title={label} aria-label={label}
                data-peak={peak.id} className={styles.peak} style={{ color: peak.color }} onClick={() => onSelect(peak.id)}>
                {level !== null && (
                  <span className="absolute inset-x-0 text-center" style={{ top: ys[i] - 25 }}>
                    <GrowthGradeMark level={level} className={quietGrade} />
                  </span>
                )}
                <span aria-hidden className={styles.summit} data-empty={level === null || undefined} style={{ top: ys[i] }} />
                <span className="truncate">{peak.label}</span>
              </Button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function GrowthDomainDistribution({ domains, capabilities, domain, onDomain, onOpen }: Props) {
  const { t } = useT();
  const peaks = useMemo<Summit[]>(() => {
    if (!domain) return domainRadarAxes(domains, capabilities);
    const color = tagColor(domain.theme as TagColorKey).name;
    return capabilities.map(cap => ({
      id: cap.id, label: cap.name, score: capabilityDisplay(cap).score, color,
      targetScore: cap.targetLevel === null ? null : levelScore(cap.targetLevel),
    }));
  }, [domains, capabilities, domain]);
  if (!peaks.length) return null;
  return (
    <div role="group" aria-label={domain?.name ?? t["growth.overview.domains"]}>
      <SurveyRange key={`${domain?.id ?? "domains"}:${peaks.map(peak => peak.id).join(",")}`} peaks={peaks} onSelect={id => {
        if (!domain) return onDomain(id);
        const capability = capabilities.find(item => item.id === id);
        if (capability) onOpen(capability);
      }} />
      {peaks.some(peak => peak.targetScore != null) && (
        <div className="mt-1 flex items-center justify-end gap-2 text-caption text-tertiary">
          <span aria-hidden className="w-5 border-t-2 border-dashed border-[var(--accent-2-text)]" />
          {t["growth.targetLevel"]}
        </div>
      )}
    </div>
  );
}

export function GradeGuide() {
  const { t } = useT();
  return (
    <div className="mb-4">
      <p className="mb-2 text-caption leading-relaxed text-secondary">{t["growth.board.surveyHint"]}</p>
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
    </div>
  );
}
