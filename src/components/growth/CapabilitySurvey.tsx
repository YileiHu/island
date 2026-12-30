import { useId, type CSSProperties } from "react";
import { useT } from "../../i18n";
import { tagColor, type PaletteColor, type TagColorKey } from "../../lib/colors";
import { seasonTitleStyle } from "../../lib/displayTitle";
import { capabilityDisplay, capabilityGap, LEVEL_GRADES, levelIndex } from "../../lib/growth";
import { useGrowthMilestone } from "../../lib/useGrowthMilestone";
import type { GrowthCapability, GrowthDomain } from "../../shared/models";
import DisplayTitle from "../DisplayTitle";
import GlowBadge from "../GlowBadge";
import { DetailFact, GrowthDetailFacts } from "./GrowthDetailLayout";
import GrowthDomainBadge from "./GrowthDomainBadge";
import GrowthGradeMark, { quietGrade } from "./GrowthGradeMark";
import { LEVEL_NAME_KEYS } from "./labels";
import desk from "../Desk.module.css";
import board from "./ExpeditionBoard.module.css";
import styles from "./CapabilitySurvey.module.css";

/* A cropped contour print in the margin. Each pane owns its SVG references. */
function Contours() {
  const id = useId();
  return (
    <svg aria-hidden className={styles.contours} viewBox="0 0 480 240" preserveAspectRatio="xMinYMid slice"
      stroke="currentColor" fill="none">
      <defs>
        <path id={id} d="M-117 4C-106-19-116-54-91-61S-33-94-7-69 8-38 41-45 93-41 94-16 133 33 101 54 74 46 49 52 17 95-26 85-59 32-92 31Q-127 28-117 4Z" />
      </defs>
      <g transform="translate(150 118) rotate(-23)">
        {Array.from({ length: 17 }, (_, i) => (
          <use key={i} href={`#${id}`} transform={`scale(${1 + i * .082})`}
            strokeWidth={i % 5 === 0 ? .85 : .45} />
        ))}
      </g>
      <path d="M0 184 86 178 202 33 404 71 245 201 86 178M245 201 202 33M404 71 458 0"
        strokeWidth="1.3" strokeDasharray="5 4" />
      <path d="M195 37 202 25 209 37ZM238 205 245 193 252 205ZM397 75 404 63 411 75Z" strokeWidth="2" />
    </svg>
  );
}

// Six detents on a 240° arc. The indicator stays outside the grade lettering.
const angle = (index: number) => 240 * (index / (LEVEL_GRADES.length - 1) - .5);

function GradeDial({ capability }: { capability: GrowthCapability }) {
  const { t } = useT();
  const ref = useGrowthMilestone(capability.id, capability.level);
  const index = levelIndex(capability.level);
  return (
    <div className={styles.dial}>
      <svg aria-hidden className={`${board.dial} absolute inset-0 size-full`} viewBox="-96 -96 192 192" fill="none">
        <circle r="93" stroke="var(--aged)" strokeWidth="3" pathLength="160" strokeDasharray=".35 .65" />
        <circle r="88" stroke="var(--thread)" />
        <circle cy="1" r="84" stroke="var(--foil)" strokeWidth="2" />
        <circle r="84" fill="var(--face)" stroke="var(--rim)" strokeWidth="3" />
        <circle r="81" stroke="var(--aged)" />
        <path d="M-64.09 37A74 74 0 1 1 64.09 37" pathLength="50"
          stroke="currentColor" strokeWidth="5" strokeDasharray=".14 .86" opacity=".64" />
        <g color="var(--grade-ink)">
          {LEVEL_GRADES.map((grade, i) => (
            <path key={grade} transform={`rotate(${angle(i)})`} d="M0 -79v11" stroke="currentColor" strokeWidth="2" />
          ))}
          <g className={styles.pointer} style={{ transform: `rotate(${angle(index)}deg)` }}>
            <path d="M-6 -81H6L0 -63Z" fill="currentColor" stroke="var(--face)" />
            <path d="M-5 -80H0V-66Z" fill="var(--glint)" opacity=".45" />
          </g>
          <path d="M-32 60H-7M7 60H32" stroke="currentColor" opacity=".56" />
          <path d="M0 56 4 60 0 64-4 60Z" fill="currentColor" />
        </g>
      </svg>
      <span ref={ref} className="relative inline-flex">
        <GrowthGradeMark level={capability.level} variant="hero" />
      </span>
      <span className="relative text-body font-semibold tracking-wide" style={seasonTitleStyle}>
        {t[LEVEL_NAME_KEYS[index]]}
      </span>
    </div>
  );
}

function GradeScale({ capability }: { capability: GrowthCapability }) {
  const { t } = useT();
  const gap = capabilityGap(capability);
  return (
    <div className={styles.scale}>
      <ol className="grid grid-cols-6" aria-label={t["growth.level"]}>
        {LEVEL_GRADES.map((letter, index) => {
          const level = index + 1;
          const current = level === capability.level;
          const target = level === capability.targetLevel;
          return (
            <li key={letter} aria-current={current || undefined}
              className="flex min-w-0 flex-col items-center gap-2">
              <span className="flex h-5 items-center">
                <GrowthGradeMark level={level} variant={current ? "chip" : "text"}
                  className={current ? undefined : quietGrade}
                  title={current ? t["growth.board.current"] : target ? t["growth.target"] : undefined} />
              </span>
              <span aria-hidden className={styles.track} data-reached={level <= capability.level || undefined}>
                {target && <span className={styles.target} data-tooltip={t["growth.target"]} />}
              </span>
            </li>
          );
        })}
      </ol>
      <GrowthDetailFacts>
        <DetailFact label={t["growth.target"]}>
          {capability.targetLevel === null
            ? t["growth.targetNone"]
            : <GrowthGradeMark level={capability.targetLevel} className={quietGrade} size="md" showName />}
        </DetailFact>
        {gap !== null && <DetailFact label={t["growth.gap"]}>{gap > 0 ? `+${gap}` : gap}</DetailFact>}
        {capability.targetLevel !== null && capability.targetDate && (
          <DetailFact label={t["growth.targetDate"]}>
            <time style={seasonTitleStyle}>{capability.targetDate}</time>
          </DetailFact>
        )}
      </GrowthDetailFacts>
    </div>
  );
}

export default function CapabilitySurvey({ capability, domain, palette }: {
  capability: GrowthCapability;
  domain: GrowthDomain | null;
  palette: PaletteColor;
}) {
  const { t } = useT();
  const display = capabilityDisplay(capability);
  const domainColor = domain ? tagColor(domain.theme as TagColorKey).name : undefined;
  return (
    <header className={`${desk.stock} ${styles.chart}`} style={{ "--grade-ink": palette.name } as CSSProperties}>
      <Contours />
      <GradeDial capability={capability} />
      <div className={styles.identity}>
        <div className="flex max-w-full flex-wrap items-center justify-center gap-2">
          <GrowthDomainBadge color={domainColor} title={domain?.name} className="max-w-full">
            {domain?.name ?? t["growth.capability.summary"]}
          </GrowthDomainBadge>
          {display.stale && <GlowBadge tone="warning" intensity={0.45}>{t["growth.staleShort"]}</GlowBadge>}
        </div>
        <DisplayTitle tier="l" as="h2" glowColor={palette.tint} title={capability.name}
          className="max-w-full text-balance text-primary [overflow-wrap:anywhere]">
          {capability.name}
        </DisplayTitle>
        <span className="text-section font-semibold tabular-nums" style={{ ...seasonTitleStyle, color: palette.name }}>
          {t["growth.rank.points"].replace("{points}", String(display.score))}
        </span>
      </div>
      <GradeScale capability={capability} />
    </header>
  );
}
