import { useId } from "react";
import { useGrowthMilestone } from "../lib/useGrowthMilestone";
import type { GrowthSeasonRankTier } from "../shared/models";
import { SEASON_RANKS } from "../shared/seasonRank";
import seals from "./assets/rank-seals.png";
import carvedSeals from "./assets/rank-seals-carved.png";
import emerald from "./assets/seal-emerald.png";
import diamond from "./assets/seal-diamond.png";
import genesis from "./assets/seal-genesis.png";

const original = { href: seals, width: 1536, height: 1024 };
const carved = { href: carvedSeals, width: 1122, height: 1402 };

// Source pixels. The cut follows the carving where it meets its old plinth.
// Only an unadorned patch of the front face supplies the stone texture.
type Carving = {
  sheet: typeof original;
  viewBox: string;
  width: number;
  cut: string;
  material: string;
};
const artwork: Record<GrowthSeasonRankTier, Carving> = {
  bronze: {
    sheet: original, viewBox: "47 33 324 320", width: 60, material: "114 404 78 42",
    cut: "M47 33H371V314H344Q338 339 319 344L278 344L261 350L202 351L167 346L137 353L105 351L105 344H86Q71 340 69 320H47Z",
  },
  silver: {
    sheet: carved, viewBox: "49 6 478 440", width: 66, material: "159 527 102 62",
    cut: "M49 6H527V413H449L436 434L404 446L381 441L335 444L247 440L212 444L113 441L107 414H49Z",
  },
  gold: {
    sheet: original, viewBox: "784 53 332 300", width: 60, material: "855 403 78 42",
    cut: "M784 53H1116V311H1085L1075 336L1064 342L1034 344L1002 348L963 353L931 350L839 350L838 344L823 342L812 335L821 303H784Z",
  },
  emerald: {
    sheet: { href: emerald, width: 1450, height: 1085 }, viewBox: "382 63 740 651", width: 68,
    material: "540 838 150 88",
    cut: "M382 63H1122V648H951Q966 695 935 700L860 712L822 704L779 714L685 712L690 702H568L517 686V648H382Z",
  },
  diamond: {
    sheet: { href: diamond, width: 1068, height: 1473 }, viewBox: "64 43 950 1009", width: 62,
    material: "294 1169 197 110",
    cut: "M64 43H1014V968H851L805 1046L617 1049L496 1051L341 1051L264 1048Q238 1040 229 1024L254 960H64Z",
  },
  radium: {
    sheet: carved, viewBox: "17 646 558 519", width: 68, material: "160 1246 101 63",
    cut: "M17 646H575V1113H430Q400 1147 359 1145Q324 1146 305 1164H280Q261 1146 219 1145Q173 1145 143 1113H17Z",
  },
  genesis: {
    sheet: { href: genesis, width: 1067, height: 1474 }, viewBox: "12 17 1042 1134", width: 67,
    material: "299 1299 193 111",
    cut: "M12 17H1054V1062H640Q676 1102 710 1122L662 1138L582 1139L524 1150L445 1143L404 1151L339 1131Q369 1098 393 1058H12Z",
  },
};

// The empty lower-right cell in rank-seals.png is the master for every rank.
// Its silhouette, both steps, the gold seam and the stud never change.
const plinth = { x: 1166, y: 806, width: 325, height: 156 };
const gilding = "M1168 859H1173Q1175 885 1210 885H1447Q1476 885 1486 859H1490Q1481 892 1448 892H1206Q1168 892 1168 859Z M1327 901L1340 918L1327 935L1314 918Z";

function SealBase({ id, material }: { id: string; material: string }) {
  return (
    <svg x="19.625" y="63.625" width="60.75" height="29.25" viewBox="1166 806 325 156"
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
        <image id={`${id}-art`} {...sheet} />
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
