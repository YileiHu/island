import { useId, useMemo, useState, type ReactNode } from "react";
import { Stamp } from "lucide-react";
import { useT } from "../../i18n";
import { seasonEnded, splitSeasonTitle } from "../../lib/growth";
import type { GrowthSeason, GrowthSeasonRank } from "../../shared/models";
import { seasonQuarterYear } from "../../shared/seasonQuarter";
import Button from "../Button";
import DiamondRule from "../DiamondRule";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import Modal from "../Modal";
import { CapabilityLaurels } from "./CapabilityHeading";
import GrowthSectionHeading from "./GrowthSectionHeading";
import GrowthSeasonRankTile from "./GrowthSeasonRankTile";
import desk from "../Desk.module.css";
import styles from "./GrowthMedalCase.module.css";

/** Only the tongue travels with the glass. The keeper stays on the wood. */
function CaseFront({ single }: { single: boolean }) {
  const id = useId();
  const face = `url(#${id}-face)`;
  const pin = `url(#${id}-pin)`;
  const fitting = { className: styles.clasp, viewBox: "0 0 50 30", fill: "none" };
  const tongue = (
    <g className={styles.tongue}>
      {single && <rect x="15" y="-2" width="20" height="7" rx="2" fill={face} />}
      <path d="M16 4H34L33 20Q33 24 29 24H21Q17 24 17 20Z" fill={face} />
      <path d="M17 5 18 20Q18 23 21 23H29" stroke="var(--foil)" strokeWidth=".8" />
      <path d="M25 10 29 15 25 20 21 15Z" fill="var(--aged)" />
      <path d="M25 11 28 15 25 18 22 15Z" fill={pin} />
      <rect x="12" y="1" width="26" height="6" rx="2" fill={pin} />
      <path d="M17 2V6M33 2V6" stroke="var(--aged)" strokeWidth=".8" />
    </g>
  );
  const keeper = (
    <svg aria-hidden focusable="false" {...fitting}>
      <defs>
        <linearGradient id={`${id}-face`} x1=".1" y1="0" x2=".88" y2=".72">
          <stop stopColor="var(--metal)" />
          <stop offset=".23" stopColor="var(--foil)" />
          <stop offset=".62" stopColor="var(--metal)" />
          <stop offset="1" stopColor="var(--aged)" />
        </linearGradient>
        <linearGradient id={`${id}-pin`} x2="0" y2="1">
          <stop stopColor="var(--metal)" />
          <stop offset=".26" stopColor="var(--glint)" />
          <stop offset=".45" stopColor="var(--foil)" />
          <stop offset=".82" stopColor="var(--aged)" />
          <stop offset="1" stopColor="var(--metal)" />
        </linearGradient>
      </defs>
      <path d="M3 9H47Q49 9 49 12V20Q49 23 46 23H40Q37 23 35 26Q33 29 29 29H21Q17 29 15 26Q13 23 10 23H4Q1 23 1 20V12Q1 9 3 9Z" fill={face} />
      <path d="M2 12Q2 10 4 10H46Q48 10 48 12" stroke="var(--foil)" />
      {[8, 42].map(x => (
        <g key={x} transform={`translate(${x} 16)`}>
          <circle cx=".45" cy=".9" r="2.8" fill="rgb(var(--c-overlay))" opacity=".23" />
          <circle r="2.6" fill={pin} stroke="var(--aged)" strokeWidth=".6" />
          <path d="M-1.5 1 1.5-1" stroke="var(--aged)" strokeLinecap="round" />
        </g>
      ))}
      <rect x="14" y="10" width="22" height="15" rx="4" fill="var(--aged)" />
      {single ? <rect x="18" y="14" width="14" height="6" rx="2" fill={pin} /> : tongue}
    </svg>
  );
  if (!single) return keeper;
  return (
    <>
      {keeper}
      <span aria-hidden className={styles.glass}>
        <svg focusable="false" {...fitting}>{tongue}</svg>
      </span>
    </>
  );
}

const LID_KEY = "ui_growth_seal_lid_open";

/** The case belongs to the desk, so changing seasons keeps the same lid position. */
function GlassDoor({ controls }: { controls: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(LID_KEY) === "1"; }
    catch { return false; }
  });
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try { localStorage.setItem(LID_KEY, next ? "1" : "0"); }
    catch { /* The door still works when storage is unavailable. */ }
  };
  const label = open ? t["growth.medals.closeLid"] : t["growth.medals.openLid"];
  return (
    <Button variant="plain" size="xs" className={styles.door} title={label} aria-label={label}
      aria-expanded={open} aria-controls={controls} onClick={toggle}>
      <CaseFront single />
    </Button>
  );
}

/** The current seal and the archive use the same case hardware. */
export function SealCaseFrame({ children, single = false }: { children: ReactNode; single?: boolean }) {
  const tray = useId();
  return (
    <div className={`${styles.frame} ${single ? styles.single : desk.materials}`}>
      {single && <GlassDoor controls={tray} />}
      <span aria-hidden className={styles.hinges}><span /><span /></span>
      <div id={tray} className={styles.rim}>
        <div className={styles.lining}>{children}</div>
      </div>
      {!single && <CaseFront single={false} />}
    </div>
  );
}

export function GrowthMedalCaseButton({ compact, onClick }: { compact: boolean; onClick: () => void }) {
  const { t } = useT();
  const label = t["growth.medals.title"];
  return (
    <Button variant="ghost" size={compact ? "icon-sm" : "xs"} title={compact ? label : undefined}
      className={styles.trigger} aria-haspopup="dialog" onClick={onClick}>
      <span aria-hidden className={`${desk.materials} ${styles.miniature}`} />
      <Stamp aria-hidden size={16} className={styles.fallback} />
      {!compact && <span className="leading-4">{label}</span>}
    </Button>
  );
}

interface CaseMedal {
  id: number;
  label: string;
  rank: GrowthSeasonRank;
}

// Index the full timeline before skipping unranked seasons. Gaps must never
// renumber a medal relative to the board. Older seasons without rank
// records and those awaiting reconciliation must also remain reachable.
function collectMedals(history: GrowthSeason[], currentId?: number) {
  const years = new Map<number, CaseMedal[]>();
  const other: { id: number; label: string; pending: boolean }[] = [];
  let count = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const { id, startDate, closedAt, title, rank } = history[i];
    if (id === currentId) continue;
    const { label } = splitSeasonTitle(title, i + 1);
    if (!closedAt || !rank) {
      other.push({ id, label, pending: !closedAt && seasonEnded(history[i]) });
      continue;
    }
    const year = seasonQuarterYear(startDate);
    const medals = years.get(year) ?? [];
    medals.push({ id, label, rank });
    years.set(year, medals);
    count++;
  }
  return { years, count, other };
}

export default function GrowthMedalCase({ open, history, currentId, selectedId, onClose, onSelectSeason }: {
  open: boolean;
  history: GrowthSeason[];
  currentId?: number;
  selectedId?: number;
  onClose: () => void;
  onSelectSeason: (id: number) => void;
}) {
  const { t } = useT();
  const { years, count, other } = useMemo(() => collectMedals(history, currentId), [history, currentId]);
  const openSeason = (id: number) => {
    onClose();
    onSelectSeason(id);
  };

  return (
    <Modal open={open} onClose={onClose} title={t["growth.medals.title"]} icon={Stamp}
      width={count <= 2 ? "520px" : "860px"}
      headerActions={count > 0 && (
        <span className="mr-2 text-caption tabular-nums text-secondary">
          {t["growth.medals.count"].replace("{count}", String(count))}
        </span>
      )}>
      <SealCaseFrame>
        {count === 0 ? (
          <div className={styles.empty}>
            <EmptyState size="card" text={t["growth.medals.empty"]}
              icon={<span aria-hidden className={styles.socket}><Stamp size={32} /></span>} />
          </div>
        ) : Array.from(years, ([year, medals]) => (
          <section key={year} className={styles.tray}>
            <h3 className="mb-3 flex items-center gap-3">
              <DiamondRule inheritColor />
              <CapabilityLaurels>
                <span className={styles.year}>{year}</span>
              </CapabilityLaurels>
              <DiamondRule mirror inheritColor />
            </h3>
            <div className={styles.row}>
              {medals.map(({ id, label, rank }) => (
                <GrowthSeasonRankTile key={id} label={label} rank={rank}
                  selected={id === selectedId} onOpen={() => openSeason(id)} />
              ))}
            </div>
          </section>
        ))}
      </SealCaseFrame>
      {other.length > 0 && (
        <section className="mt-6">
          <GrowthSectionHeading title={t["growth.medals.other"]} />
          {other.map(({ id, label, pending }) => (
            <ItemRow key={id} title={label} tooltip={label}
              active={id === selectedId} aria-current={id === selectedId} onPrimaryClick={() => openSeason(id)}
              meta={<span className="text-caption text-secondary">
                {t[pending ? "growth.pendingScore" : "growth.rank.noRecord"]}
              </span>} />
          ))}
        </section>
      )}
    </Modal>
  );
}
