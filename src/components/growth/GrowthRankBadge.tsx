import { useGrowthMilestone } from "../../lib/useGrowthMilestone";
import { useId } from "react";
import { SEASON_RANK_COLORS, seasonRankColor } from "../../lib/colors";
import type { GrowthSeasonRankTier } from "../../shared/models";
import { SEASON_RANKS } from "../../shared/seasonRank";
import bronzeBadge from "./assets/rank-bronze.png";
import silverBadge from "./assets/rank-silver.png";
import goldBadge from "./assets/rank-gold.png";
import emeraldBadge from "./assets/rank-emerald.png";
import diamondBadge from "./assets/rank-diamond-island.png";
import bellflowerBadge from "./assets/rank-genesis.png";
import obsidianBadge from "./assets/rank-radium-obsidian.png";

// All tiers are composited onto the same rank-empty.png relief before export.
// Trace just inside its bevel in 300-unit coordinates. The relief stays at 1:1.
const inset = "M150 46 C116 46 107 61 81 68 Q76 81 65 90 V170 C65 218 112 218 150 237 C188 218 235 218 235 170 V90 Q224 81 219 68 C193 61 184 46 150 46Z";

const artwork: Record<GrowthSeasonRankTier, { src: string; scale: number; motif: string }> = {
  // Waves, petals, overlapping fans, honeycomb, crystal facets, stars and circuitry.
  bronze: { src: bronzeBadge, scale: 1.09, motif: "M0 6 Q6 0 12 6 T24 6 M0 18 Q6 12 12 18 T24 18" },
  silver: { src: silverBadge, scale: 1.1, motif: "M0 0 Q24 0 24 24 Q0 24 0 0 M24 0 Q0 0 0 24 Q24 24 24 0" },
  gold: { src: goldBadge, scale: 1.035, motif: "M0 18 A12 12 0 0 1 24 18 M4 18 A8 8 0 0 1 20 18 M0 6 Q6 6 12 0 Q18 6 24 6" },
  emerald: { src: emeraldBadge, scale: 1.1, motif: "M0 4 12 0 24 4 V12 L12 16 0 12Z M12 16V24" },
  diamond: { src: diamondBadge, scale: 1.09, motif: "M12 0 24 12 12 24 0 12Z M0 12H24 M12 0V24" },
  rainbow: { src: bellflowerBadge, scale: 1.085, motif: "M6 3V9 M3 6H9 M18 16V20 M16 18H20 M5 20H6 M20 6H21" },
  radium: { src: obsidianBadge, scale: 1.09, motif: "M0 5H8L16 13H24 M5 24V15H10L16 21V24 M5 0V5 M16 0V4" },
};

// Match the rim's midtones in sRGB. Each row sums to one so neutral plate pixels stay neutral.
const centerGrade: Partial<Record<GrowthSeasonRankTier, string>> = {
  gold: ".94 .06 0 0 0   0 1 0 0 0   0 .25 .75 0 0   0 0 0 1 0",
  emerald: "1.64 -.64 0 0 0   -.16 1.16 0 0 0   0 .46 .54 0 0   0 0 0 1 0",
  diamond: ".74 .26 0 0 0   0 1 0 0 0   0 .32 .68 0 0   0 0 0 1 0",
};

export default function GrowthRankBadge({
  index,
  className = "",
  glowColor,
  seasonId,
  settled,
  stars = 0,
}: {
  index: number;
  className?: string;
  glowColor?: string;
  seasonId?: number;
  settled?: boolean;
  stars?: number;
}) {
  const id = useId();
  const badge = useGrowthMilestone(seasonId, index + stars, settled);
  const tier = SEASON_RANKS[index].key;
  const { src, scale, motif } = artwork[tier];
  const grade = centerGrade[tier];
  const gradeRim = tier === "radium";
  const offset = tier === "gold" ? -2.5 : 0;
  const centerTransform = `translate(${150 + offset} 138) scale(${scale}) translate(-150 -138)`;
  const artworkSvg = (
    <svg
      viewBox="0 0 300 300"
      aria-hidden="true"
      className={`growth-rise block aspect-square shrink-0 select-none ${className}`}
      style={{ color: seasonRankColor(index).bar, filter: glowColor ? `drop-shadow(0 0 14px ${glowColor})` : undefined }}
    >
      <defs>
        <linearGradient id={`${id}-bevel`} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".85" />
          <stop offset=".55" stopColor="currentColor" stopOpacity=".08" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".55" />
        </linearGradient>
        <clipPath id={`${id}-inset`}><path d={inset} /></clipPath>
        {/* Scaling the artwork crops its baked shadow. Anchor both penumbras to the fixed rim. */}
        <filter id={`${id}-rim-shadow`} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="9" result="soft" />
          <feOffset in="soft" dy="3" result="cast" />
          <feGaussianBlur in="SourceAlpha" stdDeviation="3.5" result="contact" />
          <feComposite in="cast" in2="contact" operator="arithmetic" k2=".95" k3=".42" />
        </filter>
        <image id={`${id}-art`} href={src} width="300" height="300" />
        {(grade || gradeRim) && (
          <filter id={`${id}-grade`} colorInterpolationFilters="sRGB">
            {grade ? (
              <feColorMatrix values={grade} />
            ) : (
              <>
                {/* Neutral obsidian with deeper shadows and intact specular highlights. */}
                <feColorMatrix type="saturate" values="0" />
                <feComponentTransfer>
                  <feFuncR type="gamma" exponent="1.16" />
                  <feFuncG type="gamma" exponent="1.16" />
                  <feFuncB type="gamma" exponent="1.16" />
                </feComponentTransfer>
              </>
            )}
          </filter>
        )}
        <use id={`${id}-center`} href={`#${id}-art`}
          transform={centerTransform} />
        {tier === "rainbow" && (
          <>
            {/* Keep the iridescence in the polished mid-highs, leaving the white glints intact. */}
            <filter id={`${id}-polish`} colorInterpolationFilters="sRGB">
              <feColorMatrix type="luminanceToAlpha" />
              <feComponentTransfer>
                <feFuncA type="table" tableValues="0 0 0 .45 1 0" />
              </feComponentTransfer>
            </filter>
            <mask id={`${id}-petals`} style={{ maskType: "alpha" }}>
              <use href={`#${id}-center`} filter={`url(#${id}-polish)`} />
            </mask>
            <linearGradient id={`${id}-sheen`} x1="0" y1="0" x2=".38" y2=".32" spreadMethod="reflect">
              <stop stopColor={SEASON_RANK_COLORS.radium.bar} />
              <stop offset=".42" stopColor={SEASON_RANK_COLORS.diamond.bar} />
              <stop offset=".7" stopColor="currentColor" stopOpacity=".3" />
              <stop offset="1" stopColor={SEASON_RANK_COLORS.gold.bar} stopOpacity=".55" />
            </linearGradient>
          </>
        )}
        {/* Select the dark neutral plate, tapering off in deep shadows and highlights. */}
        <filter id={`${id}-tone`} colorInterpolationFilters="sRGB">
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  .33 .34 .33 0 0" />
          <feComponentTransfer>
            <feFuncA type="table" tableValues="0 .85 1 .2 0 0 0 0 0 0 0" />
          </feComponentTransfer>
          <feComposite in2="SourceGraphic" operator="in" result="midtone" />
          <feColorMatrix in="SourceGraphic" type="saturate" values="0" />
          <feBlend in2="SourceGraphic" mode="difference" />
          <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -8 -8 -8 0 1" />
          <feComposite in2="midtone" operator="in" />
        </filter>
        <mask id={`${id}-plate`}>
          <use href={`#${id}-center`} filter={`url(#${id}-tone)`} />
          {/* Obsidian shares the plate's neutral tones. Exclude the figure from the tint and grain. */}
          {tier === "radium" && (
            <path transform={centerTransform}
              d="M150 63 L142 69 144 88 127 93 117 103 99 107 84 102 74 108 86 115 121 114 134 107 139 118 133 134 140 162 137 175 143 200 142 214 150 231 159 214 158 200 164 175 161 162 168 134 162 118 167 107 181 114 215 115 226 108 216 102 201 107 183 103 173 93 156 88 159 69Z" />
          )}
        </mask>
        <pattern id={`${id}-grain`} width="24" height="24" patternUnits="userSpaceOnUse">
          <path d={motif} fill="none" stroke="currentColor" strokeWidth="1.2" />
        </pattern>
      </defs>
      <use href={`#${id}-art`} filter={gradeRim ? `url(#${id}-grade)` : undefined} />
      <g clipPath={`url(#${id}-inset)`}>
        <use href={`#${id}-center`} filter={grade ? `url(#${id}-grade)` : undefined} />
        {tier === "rainbow" && (
          <path d={inset} mask={`url(#${id}-petals)`} fill={`url(#${id}-sheen)`} opacity=".26" />
        )}
        <g mask={`url(#${id}-plate)`}>
          <path d={inset} fill="currentColor" opacity=".23" />
          <path d={inset} fill={`url(#${id}-grain)`} opacity=".12" />
          <path d={inset} fill="none" stroke="currentColor" strokeWidth="14"
            filter={`url(#${id}-rim-shadow)`} />
        </g>
        <path d={inset} fill="none" stroke={`url(#${id}-bevel)`} strokeWidth="3" />
      </g>
    </svg>
  );
  return seasonId === undefined ? artworkSvg : (
    <span ref={badge} aria-hidden className="block shrink-0">{artworkSvg}</span>
  );
}
