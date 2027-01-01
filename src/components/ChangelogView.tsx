import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronRight, ChevronUp, History, Landmark, SearchX } from "lucide-react";
import type { ChangelogEntry } from "../data/changelog";
import { useT } from "../i18n";
import { releaseHistory, releaseMonths } from "../lib/changelog";
import { dateLabel } from "../lib/dates";
import { useSetToggle } from "../lib/useToggleSet";
import Button from "./Button";
import Collapse from "./Collapse";
import DiamondRule from "./DiamondRule";
import DisplayTitle from "./DisplayTitle";
import EmptyState from "./EmptyState";
import GlowBadge from "./GlowBadge";
import IndexedPage from "./IndexedPage";
import { CompassRose } from "./IslandBrand";
import ItemRow from "./ItemRow";
import SearchHighlight from "./SearchHighlight";
import SelectButton from "./SelectButton";
import type { SystemPageProps } from "./SystemPane";
import { useToolbarContribution } from "./toolbar/ToolbarProvider";
import styles from "./ChangelogView.module.css";

const PAGE_SIZE = 6;

export default function ChangelogView({ toolbarScope, trailing, compact }: SystemPageProps) {
  const { t, lang } = useT();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggle = useSetToggle(setExpanded);
  const scrollRef = useRef<HTMLDivElement>(null);
  const { days, count, versions, keywords } = useMemo(
    () => releaseHistory(query, scope, limit), [query, scope, limit],
  );

  useLayoutEffect(() => {
    setLimit(PAGE_SIZE);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [query, scope]);

  const scopes = useMemo(() => [
    { value: "", label: t["changelog.all"], icon: <History size={14} /> },
    { value: "milestones", label: t["changelog.milestones"], icon: <Landmark size={14} /> },
    ...releaseMonths.map((month, index) => ({
      value: month,
      label: dateLabel(month + "-01", lang, { year: "numeric", month: "long" }),
      icon: <CalendarDays size={14} />,
      dividerBefore: !index || month.slice(0, 4) !== releaseMonths[index - 1].slice(0, 4),
    })),
  ], [lang, t]);
  const toolbar = useMemo(() => ({
    title: <h1 className="min-w-0 truncate" data-tooltip={t["changelog.title"]}>{t["changelog.title"]}</h1>,
    search: { id: "changelog", value: query, onChange: setQuery, placeholder: t["changelog.search"] },
    tabs: (
      <SelectButton variant="pill" keyboard align="right" iconOnly={compact} className={compact ? "w-14" : "w-40"}
        ariaLabel={t["changelog.scope"]} value={scope} options={scopes} onChange={setScope} />
    ),
    trailing,
  }), [compact, query, scope, scopes, t, trailing]);
  useToolbarContribution(toolbarScope, toolbar);

  const clear = () => { setQuery(""); setScope(""); };
  const filtered = !!scope || !!query.trim();
  return (
    <IndexedPage scrollRef={scrollRef} navLabel={t["changelog.title"]} pageClassName={styles.folio}>
      <div aria-hidden className={styles.margins}>
        <div className={styles.casts}>
          <span className={styles.ascending} />
          <span className={styles.descending} />
        </div>
      </div>
      {count === 0 ? (
        <EmptyState size="module" fill title={t["global.empty"]} icon={<SearchX size={32} className="text-faint" />}
          cta={{ label: t["catalog.clearFilters"], onClick: clear }} />
      ) : (
        <>
          {filtered && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-caption text-secondary">
              <span role="status">
                {scope && <>{scopes.find(item => item.value === scope)?.label} · </>}
                {t["changelog.found"].replace("{count}", String(count))}
              </span>
              <Button variant="ghost" size="xs" onClick={clear}>{t["catalog.clearFilters"]}</Button>
            </div>
          )}
          <div className={styles.timeline}>
            <Summit />
            {Array.from(days, ([date, rows]) => (
              <section key={date} className={styles.day}>
                <h2 className={styles.date}>
                  <time dateTime={date} className="font-display text-lg font-semibold tabular-nums text-primary">
                    {dateLabel(date, lang, { year: "numeric", month: "long", day: "numeric" })}
                  </time>
                  <DiamondRule mirror />
                </h2>
                {rows.map(({ entry, lines }) => (
                  <Release key={entry.version} entry={entry} lines={lines} versions={versions} keywords={keywords}
                    open={expanded.has(entry.version)} toggle={toggle} />
                ))}
              </section>
            ))}
          </div>
          {limit < count && (
            <div className="mt-6 flex justify-center">
              <Button variant="ghost" size="xs" onClick={() => setLimit(value => value + PAGE_SIZE)}>
                <ChevronDown size={14} aria-hidden />{t["changelog.earlier"]}
              </Button>
            </div>
          )}
        </>
      )}
    </IndexedPage>
  );
}

function Release({ entry, lines, versions, keywords, open, toggle }: {
  entry: ChangelogEntry;
  lines: string[];
  versions: string[];
  keywords: string[];
  open: boolean;
  toggle: (version: string) => void;
}) {
  const { t } = useT();
  const rowRef = useRef<HTMLDivElement>(null);
  const expandable = !!(entry.description || entry.highlights?.length || entry.changes?.length);
  function collapse() {
    toggle(entry.version);
    rowRef.current?.focus({ preventScroll: true });
    rowRef.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }
  return (
    <article className={styles.release}>
      <ItemRow rowRef={rowRef} multiline className="-mx-2 scroll-mt-3"
        aria-expanded={expandable ? open : undefined}
        onPrimaryClick={expandable ? () => toggle(entry.version) : undefined}
        title={
          <span className={styles.entry}>
            <span className={styles.label}>
              <span className="inline-flex items-center gap-1">
                <DisplayTitle as="span" tier="s" glowColor="var(--accent-muted)" className="text-[var(--accent-text)]">
                  <SearchHighlight text={`v${entry.version}`} terms={versions} />
                </DisplayTitle>
                {expandable && <ChevronRight size={14} aria-hidden
                  className={`shrink-0 text-tertiary transition-transform ${open ? "rotate-90" : ""}`} />}
              </span>
              {entry.milestone && <GlowBadge tone="accent">{t["changelog.milestone"]}</GlowBadge>}
            </span>
            <span className={styles.pin} aria-hidden data-milestone={entry.milestone} />
            <span className="grid min-w-0 gap-1 leading-6">
              {lines.map((line, index) => (
                <span key={index} className={styles.point}><SearchHighlight text={line} terms={keywords} /></span>
              ))}
            </span>
          </span>
        } />
      {expandable && (
        <Collapse open={open} unmountOnExit>
          <ReleaseNotes entry={entry} terms={keywords} onCollapse={collapse} />
        </Collapse>
      )}
    </article>
  );
}

function ReleaseNotes({ entry, terms, onCollapse }: {
  entry: ChangelogEntry;
  terms: string[];
  onCollapse: () => void;
}) {
  const { t } = useT();
  const text = (value: string) => <SearchHighlight text={value} terms={terms} />;
  const list = (items: string[]) => (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-[var(--accent-2-text)]">
      {items.map((item, index) => <li key={index}>{text(item)}</li>)}
    </ul>
  );
  return (
    <div className={`${styles.notes} space-y-4 break-words pb-4 pt-2 text-control leading-relaxed text-secondary`}>
      {entry.description && <p>{text(entry.description)}</p>}
      {entry.highlights?.map((group, index) => (
        <section className="space-y-1.5" key={index}>
          <h3 className="text-body font-semibold text-primary">{text(group.title)}</h3>
          <p>{text(group.description)}</p>
          {list(group.items)}
        </section>
      ))}
      {!!entry.changes?.length && (
        <section className="space-y-1.5">
          {!!entry.highlights?.length && <h3 className="text-body font-semibold text-primary">{t["changelog.other"]}</h3>}
          {list(entry.changes)}
        </section>
      )}
      {(!!entry.highlights?.length || (entry.changes?.length ?? 0) > 4) && (
        <Button variant="ghost" size="xs" onClick={onCollapse}>
          <ChevronUp size={14} aria-hidden />{t["changelog.collapse"].replace("{version}", entry.version)}
        </Button>
      )}
    </div>
  );
}

// A small metal crest seated directly on the first step of the binding.
function Summit() {
  const metal = useId();
  return (
    <svg aria-hidden className={styles.summit} viewBox="0 0 92 76" fill="none">
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="var(--aged)" />
          <stop offset=".33" stopColor="var(--foil)" />
          <stop offset=".48" stopColor="var(--glint)" />
          <stop offset=".66" stopColor="var(--metal)" />
          <stop offset="1" stopColor="var(--aged)" />
        </linearGradient>
      </defs>
      <g transform="translate(46 40)" stroke="var(--metal)">
        <circle r="28" opacity=".55" />
        {Array.from({ length: 25 }, (_, i) => (
          <path key={i} transform={`rotate(${(i - 12) * 10})`} d={i % 3 ? "M0-31v-3" : "M0-30v-8"} />
        ))}
        <path d="M-45 0h18M27 0h18M0-40l2 6-2 5-2-5z" fill="var(--foil)" />
      </g>
      <g fill={`url(#${metal})`} stroke="var(--aged)" strokeWidth=".65">
        <path d="M27 59V34a19 19 0 0 1 38 0v25Z" />
        <path fill="var(--cloth)" d="M33 58V35a13 13 0 0 1 26 0v23Z" />
        <path d="M25 33h10v4H25zM57 33h10v4H57zM27 37h6v20h-6zM59 37h6v20h-6z" />
        <path d="M26 56h40v4H26zM23 60h46v4H23zM20 64h52v5H20zM31 69h30v5H31z" />
      </g>
      <svg x="34" y="27" width="24" height="24">
        <CompassRose className="text-[var(--glint)]" />
      </svg>
    </svg>
  );
}
