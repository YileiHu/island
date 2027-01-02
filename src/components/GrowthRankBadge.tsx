import { useId } from "react";
import { useGrowthMilestone } from "../lib/useGrowthMilestone";
import sealLayout from "./assets/rank-seals.json";
import { SEASON_RANKS } from "../shared/seasonRank";
import seals from "./assets/rank-seals.png";
import carvedSeals from "./assets/rank-seals-carved.png";
import emerald from "./assets/seal-emerald.png";
import diamond from "./assets/seal-diamond.png";
import genesis from "./assets/seal-genesis.png";

const original = { href: seals, width: 1536, height: 1024 };
const sheets: Record<string, typeof original> = {
  "rank-seals.png": original,
  "rank-seals-carved.png": { href: carvedSeals, width: 1122, height: 1402 },
  "seal-emerald.png": { href: emerald, width: 1450, height: 1085 },
  "seal-diamond.png": { href: diamond, width: 1068, height: 1473 },
  "seal-genesis.png": { href: genesis, width: 1067, height: 1474 },
};

// Shared with Android. The cut follows each carving where it meets its old plinth.
// An unadorned patch of the front face supplies the new plinth's stone texture.
const { artwork, plinth, gilding } = sealLayout;

function SealBase({ id, material }: { id: string; material: string }) {
  return (
    <svg x="19.625" y="63.625" width="60.75" height="29.25"
      viewBox={`${plinth.x} ${plinth.y} ${plinth.width} ${plinth.height}`}
      preserveAspectRatio="none" overflow="hidden">
      <defs>
        <image id={`${id}-base`} {...original} />
        <mask id={`${id}-stone`} maskUnits="userSpaceOnUse" {...plinth} style={{ maskType: "alpha" }}>
          <use href={`#${id}-base`} />
        </mask>
        <clipPath id={`${id}-gold`}><path d={gilding} /></clipPath>
      </defs>
      <g mask={`url(#${id}-stone)`} style={{ isolation: "isolate" }}>
        <use href={`#${id}-base`} filter="grayscale(1) brightness(1.5)" />
        <svg {...plinth} viewBox={material} preserveAspectRatio="none" style={{ mixBlendMode: "overlay" }}>
          <use href={`#${id}-art`} />
        </svg>
        <use href={`#${id}-base`} clipPath={`url(#${id}-gold)`} />
      </g>
    </svg>
  );
}

export default function GrowthRankBadge({
  index,
  className = "",
  seasonId,
  settled,
  stars = 0,
}: {
  index: number;
  className?: string;
  seasonId?: number;
  settled?: boolean;
  stars?: number;
}) {
  const badge = useGrowthMilestone(seasonId, index + stars, settled);
  const id = useId();
  const tier = SEASON_RANKS[index].key;
  const { sheet, viewBox, width, cut, material } = artwork[tier];
  const artworkSvg = (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`block aspect-square shrink-0 select-none ${className}`}
    >
      <defs>
        <image id={`${id}-art`} {...sheets[sheet]} />
        <clipPath id={`${id}-cut`}><path d={cut} /></clipPath>
        <radialGradient id={`${id}-contact`}>
          <stop stopColor="rgb(var(--c-overlay))" stopOpacity=".85" />
          <stop offset="1" stopColor="rgb(var(--c-overlay))" stopOpacity="0" />
        </radialGradient>
      </defs>
      <SealBase id={id} material={material} />
      <ellipse cx="50" cy="69.2" rx="24" ry="2.8" fill={`url(#${id}-contact)`} />
      <svg x={50 - width / 2} y="6.5" width={width} height="64" viewBox={viewBox}
        preserveAspectRatio="none" overflow="hidden">
        <use href={`#${id}-art`} clipPath={`url(#${id}-cut)`} />
      </svg>
    </svg>
  );
  return seasonId === undefined ? artworkSvg : (
    <span ref={badge} aria-hidden className="block shrink-0">{artworkSvg}</span>
  );
}
