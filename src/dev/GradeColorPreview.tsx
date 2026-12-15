// Dev-only preview of the grade marks and radar dots.
import { useId } from "react";
import { useT } from "../i18n";
import GrowthGradeMark from "../components/growth/GrowthGradeMark";
import { LEVEL_GRADES } from "../lib/growth";
import { SSS_FILL, SSS_LETTER, SSS_RAINBOW_STOPS } from "../lib/colors";

function SectionLabel({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="text-caption font-medium text-primary">{title}</span>
      <span className="text-meta text-faint">{hint}</span>
    </div>
  );
}

function SssRadarDot() {
  const rainbowId = `sss-dot-${useId().replace(/:/g, "")}`;
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" role="img" aria-label="SSS 雷达顶点">
      <defs>
        <linearGradient id={rainbowId} x1="0" y1="0" x2="1" y2="1">
          {SSS_RAINBOW_STOPS.map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="13" fill={SSS_FILL} opacity="0.22" />
      <circle
        cx="20"
        cy="20"
        r="8"
        fill={SSS_FILL}
        stroke={`url(#${rainbowId})`}
        strokeWidth="1.8"
      />
      <circle cx="20" cy="20" r="2" fill={SSS_LETTER} opacity="0.85" />
    </svg>
  );
}

export default function GradeColorPreview() {
  const { t } = useT();
  return (
    <div className="space-y-6">
      <section>
        <SectionLabel
          title="裸字 · text / hero"
          hint="C–SS 下移一档；SSS 白字 + 自适应光晕，不描边；hero 64px 只用于能力详情"
        />
        <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-2">
          {LEVEL_GRADES.map((_grade, index) => (
            <GrowthGradeMark key={index} level={index + 1} showName />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-6">
          <GrowthGradeMark level={6} variant="hero" />
          <GrowthGradeMark level={4} variant="hero" />
          <span className="text-meta text-faint">hero · 64px</span>
        </div>
      </section>

      <section>
        <SectionLabel
          title="chip · 六档"
          hint="h-5 GlowBadge；SSS 彩虹笔触与深色字母"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {LEVEL_GRADES.map((_grade, index) => (
            <GrowthGradeMark key={index} level={index + 1} variant="chip" />
          ))}
        </div>
      </section>

      <section>
        <SectionLabel
          title={`SSS ${t["growth.levelName.6"]}`}
          hint="白字光晕与雷达彩虹环"
        />
        <div className="mt-3 grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <GrowthGradeMark level={6} size="md" showName />
            <p className="text-meta text-faint">text md · 白字 + 自适应光晕</p>
          </div>
          <div className="space-y-2">
            <SssRadarDot />
            <p className="text-meta text-faint">雷达顶点 · 黑点 + 彩虹环</p>
          </div>
        </div>
      </section>

      <p className="text-meta text-faint">
        字体 Cinzel（SIL OFL 1.1）+ 700 字重；text / hero 是裸字，chip 用共享
        GlowBadge；size 只影响 text。
      </p>
    </div>
  );
}
