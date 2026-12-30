import { memo, useLayoutEffect, useRef, type ReactNode } from "react";
import { LayoutGrid, RadioTower } from "lucide-react";
import { useT } from "../i18n";
import EmptyState from "./EmptyState";
import NavItem from "./NavItem";
import SelectButton, { type SelectGroup, type SelectOption } from "./SelectButton";
import { SidebarNavigation, SidebarSectionHeading } from "./Sidebar";
import { useElementSize } from "./useElementSize";
import desk from "./Desk.module.css";
import receiver from "./SearchReceiver.module.css";

export const RECEIVER_WIDTH = "clamp(660px, 72vw, 828px)";
// Focus stays in the search field while the active tile moves.
export const RECEIVER_TILE_FOCUS = "outline outline-2 outline-offset-1 outline-accent";

// The first stop is "All". Each other stop follows the same order as Tab.
const TuningDial = memo(function TuningDial({ stop, intervals, centered }: { stop: number; intervals: number; centered: boolean }) {
  const bearing = (step: number) => -60 + 120 * step / intervals;
  return (
    <div aria-hidden className={`${receiver.dial} ${centered ? "mx-8" : ""}`}>
      <svg viewBox="0 0 144 80" fill="none" stroke="currentColor" strokeLinecap="round">
        <path d="M18.3 38A62 62 0 0 1 125.7 38 M29.6 44.5A49 49 0 0 1 114.4 44.5" opacity=".5" />
        {Array.from({ length: intervals * 4 + 1 }, (_, i) => (
          <path key={i} transform={`rotate(${bearing(i / 4)} 72 69)`}
            d={i % 4 ? "M72 10v3" : "M72 10v7"} strokeWidth={i % 4 ? .8 : 1.8} />
        ))}
        {/* An engraved radio mast on the headland, behind the moving hand. */}
        <g strokeWidth="1.2" strokeLinejoin="round" opacity=".68">
          <path d="M22 57h100M33 61h22m35 0h21M39 65h9m48 0h7M43 57l9-4 6 1 8-4h12l5 3 4-1 13 5" />
          <path d="M67 50l5-18 5 18m-8-7 8 7m-2-7-8 7m3-10h4M66 29a6 6 0 0 0 0 8m12 0a6 6 0 0 0 0-8M63 26a10 10 0 0 0 0 14m18 0a10 10 0 0 0 0-14" />
          <circle cx="72" cy="32" r="1.5" fill="currentColor" />
        </g>
        <g className={receiver.needle} style={{ transform: `rotate(${bearing(stop)}deg)` }}>
          <path d="M72 9l1.5 60h-3Z" fill="currentColor" strokeWidth=".6" />
          <circle cx="72" cy="10" r="1.8" fill="currentColor" />
        </g>
      </svg>
    </div>
  );
});

export function ReceiverKeys({ confirmLabel, commands = false }: { confirmLabel: string; commands?: boolean }) {
  const { t } = useT();
  const shortcuts: [string[], string][] = [
    [["↑", "↓"], t["global.keySelect"]], [["Enter"], confirmLabel],
    [["Tab"], t["global.keyFilter"]],
  ];
  if (commands) shortcuts.push([[">"], t["global.keyActions"]]);
  shortcuts.push([["Esc"], t["common.close"]]);
  return (
    <div className={`${receiver.keys} flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 text-caption text-secondary`}>
      <span className={receiver.grille} aria-hidden />
      {shortcuts.map(([keys, label]) => (
        <span key={keys[0]} className="flex items-center gap-1">
          {keys.map(key => <kbd key={key} className="surface-raised rounded-chip border border-[var(--inset-border)] px-1.5 py-0.5 font-sans text-meta">{key}</kbd>)}
          {label}
        </span>
      ))}
    </div>
  );
}

function ResultCounter({ position, count }: { position?: number; count: number }) {
  const { t } = useT();
  const label = position === undefined
    ? t["global.resultCount"].replace("{count}", String(count))
    : t["global.position"].replace("{current}", String(position)).replace("{total}", String(count));
  return (
    <span className={`${receiver.counter} font-mono tabular-nums`} role="img" aria-label={label} data-tooltip={label}>
      {position !== undefined && <><strong>{position}</strong> / </>}{count}
    </span>
  );
}

export function ReceiverEmpty({ text }: { text: string }) {
  return <EmptyState size="module" fill text={text}
    icon={<RadioTower size={32} strokeWidth={1.3} className="text-[var(--accent-text)]" />} />;
}

type Props = {
  input: ReactNode;
  allLabel: string;
  value: string;
  onChange: (value: string) => void;
  state: "tuning" | "ready" | "idle";
  position?: number;
  count: number;
  children: ReactNode;
} & ({ groups: SelectGroup[]; options?: never } | { options: SelectOption[]; groups?: never });

/** Shared case and controls. The caller owns the query, result layout and commit action. */
export default function SearchReceiver({
  input, allLabel, value, onChange, groups, options, state, position, count, children,
}: Props) {
  const { t, lang } = useT();
  const [measure, { width, height }] = useElementSize<HTMLDivElement>({ measureOnMount: true });
  const compact = width > 0 && width < 600;
  const categories = groups ? groups.flatMap(group => group.options) : options;
  const index = categories.findIndex(option => option.value === value);
  // The icon catalog has longer English category names. Center the dial over its keys.
  const longLabels = !groups && lang === "en";
  const activeType = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    activeType.current?.scrollIntoView({ block: "nearest" });
  }, [compact, value, height]);

  function station({ value: id, label, icon }: SelectOption) {
    return <NavItem key={id} ref={value === id ? activeType : undefined} active={value === id}
      leading={icon} label={label} onClick={() => onChange(id)} />;
  }

  return (
    <div ref={measure} className={`flex flex-col gap-3 ${receiver.panel}`}>
      <div className="flex gap-4">
        {!compact && categories.length > 0 &&
          <TuningDial stop={index + 1} intervals={categories.length} centered={longLabels} />}
        <div className={receiver.readout}>
          {input}
          <div className={`${receiver.signal} flex items-center gap-3 text-caption text-secondary`} data-state={state}>
            {compact ? (
              <SelectButton variant="pill" className="w-36 min-w-0" keyboard
                groups={groups} options={options} emptyLabel={allLabel} value={value} onChange={onChange} />
            ) : <span className="truncate font-medium">{categories[index]?.label ?? allLabel}</span>}
            <svg aria-hidden viewBox="0 0 360 20" preserveAspectRatio="none" fill="none" stroke="currentColor">
              <path vectorEffect="non-scaling-stroke" d="M0 10h86l5-2 5 4 6-2h19l6-3 5 6 6-3h15l5-4 4 8 5-11 5 14 5-16 6 18 5-15 5 12 5-10 5 7 4-3h19l6-3 5 6 6-3h15l7-2 5 4 6-2h84" />
            </svg>
            {count > 0 && <ResultCounter position={position} count={count} />}
          </div>
        </div>
      </div>
      <div className={`flex gap-4 ${receiver.console}`}>
        {!compact && (
          <nav aria-label={allLabel} className={`shrink-0 overflow-y-auto ${longLabels ? "w-52" : "w-36"}`}>
            <SidebarNavigation className={receiver.stations}>
              {station({ value: "", label: t["growth.activity.all"], icon: <LayoutGrid size={16} /> })}
              {groups ? groups.map(group => (
                <div key={group.label} role="group" aria-label={group.label} className="grid min-w-0 gap-1">
                  <SidebarSectionHeading label={group.label} />
                  {group.options.map(station)}
                </div>
              )) : options.map(station)}
            </SidebarNavigation>
          </nav>
        )}
        <div className={`flex min-w-0 flex-1 flex-col gap-3 [contain:size] ${desk.stock} ${receiver.roll}`}>
          {children}
        </div>
      </div>
    </div>
  );
}
