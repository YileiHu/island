import { memo, useCallback, useDeferredValue, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Inbox, Link2, MailPlus, RefreshCw, Send, Unlink } from "lucide-react";
import { useT } from "../i18n";
import type { ObjectRelation, ObjectTarget, RelationSource } from "../shared/models";
import { searchScore, searchTerms } from "../shared/search";
import { menuGroups } from "../lib/menuGroups";
import { toRelativePath } from "../lib/paths";
import { objectKey, objectKindIcon, objectKindLabel } from "../lib/objects";
import { useObjectActions } from "../lib/useObjectActions";
import { useObjectRelations } from "../lib/useObjectRelations";
import { useDelayedLoading } from "../lib/useTidePhase";
import Button from "./Button";
import ConfirmDialog from "./ConfirmDialog";
import DashedCard from "./DashedCard";
import EmptyState from "./EmptyState";
import ItemRow from "./ItemRow";
import { ObjectPickerModal } from "./ObjectPicker";
import PageControls from "./PageControls";
import PropertyShell from "./PropertyShell";
import RetryNotice from "./RetryNotice";
import SearchHighlight from "./SearchHighlight";
import SearchInput from "./SearchInput";
import SectionAddButton from "./SectionAddButton";
import SectionCard from "./SectionCard";
import { SkeletonRows } from "./Skeleton";
import Spinner from "./Spinner";
import styles from "./PropertyShell.module.css";

const sections: RelationSource[] = ["manual", "parent", "child", "outgoing", "incoming"];
const icons = { manual: Link2, parent: ArrowUpRight, child: ArrowDownLeft, outgoing: Send, incoming: Inbox };
const pageSize = 10;
type Leave = (next: () => void) => void;
type Relations = ReturnType<typeof useObjectRelations>;

export default function ObjectRelations({ target }: { target: ObjectTarget }) {
  const { catalog, showRelations } = useObjectActions();
  const { t } = useT();
  const relations = useObjectRelations(target);
  const close = useCallback(() => showRelations(null), [showRelations]);
  const leave = useCallback((next: () => void) => { close(); next(); }, [close]);
  const record = "uid" in target.ref ? catalog.get(objectKey(target.ref)) : undefined;
  const entry = record?.challenge ?? record?.season ?? record?.artifact ?? record?.capability;
  return <PropertyShell close={close} icon={objectKindIcon(target.ref.kind)} title={t["relations.title"]}
    kind={target.ref.kind === "media" ? undefined : target.ref.kind} date={entry?.createdAt} links={relations.manualCount}
    address={<RelationAddress relations={relations} name={relations.result?.subject.title ?? record?.title} />}
    actions={<RelationRebuildButton relations={relations} />} onPaste={relations.onPaste}>
    <ObjectRelationsPanel relations={relations} leave={leave} />
  </PropertyShell>;
}

export function RelationAddress({ relations, name }: { relations: Relations; name?: string }) {
  const { t } = useT();
  const { result, pending, indexedReady, manualReady } = relations;
  return <div className="space-y-1 py-2">
    {name && <h3 className="select-text text-section font-semibold text-primary [overflow-wrap:anywhere]">{name}</h3>}
    <div className="flex flex-wrap gap-x-2 text-caption tabular-nums text-tertiary" aria-live="polite">
      {result && <span>{objectKindLabel(t, result.subject.ref.kind)}</span>}
      {manualReady && indexedReady && result && <span className="font-medium text-[var(--accent-text)]">
        {t["relations.total"].replace("{count}", String(result.rows.length))}
      </span>}
      {!indexedReady && pending && <span>{t["relations.indexing"]}</span>}
    </div>
    <p className="text-caption text-tertiary">{t["relations.immediate"]}</p>
  </div>;
}

export function RelationRebuildButton({ relations }: { relations: Relations }) {
  const { t } = useT();
  return (
    <Button variant="ghost" size="icon-sm" disabled={relations.pending}
      title={t["relations.rebuild"]} onClick={() => void relations.refresh(true)}>
      {relations.pending ? <Spinner /> : <RefreshCw size={16} />}
    </Button>
  );
}

function relationPath({ other }: ObjectRelation) {
  return other.hint ? toRelativePath(other.hint.path, other.hint.root) : "";
}

export function ObjectRelationsPanel({ relations, leave }: { relations: Relations; leave: Leave }) {
  const { t } = useT();
  const { result, failed, pending, manualReady, indexedReady, refresh, setPicking, setUnlink } = relations;
  const showLoader = useDelayedLoading(pending);
  const [query, setQuery] = useState("");
  const filter = useDeferredValue(query.trim());
  const terms = useMemo(() => searchTerms(filter), [filter]);
  const groups = useMemo(() => {
    const grouped = new Map<RelationSource, ObjectRelation[]>();
    for (const item of result?.rows ?? []) {
      if (terms.length && searchScore(terms, item.other.title,
        objectKindLabel(t, item.other.ref.kind) + " " + relationPath(item)) < 0) continue;
      const group = grouped.get(item.source);
      if (group) group.push(item);
      else grouped.set(item.source, [item]);
    }
    return grouped;
  }, [result, terms, t]);
  const add = useCallback(() => setPicking(true), [setPicking]);
  return <>
    <div className="min-h-28 space-y-3">
      {(failed || result?.incomplete) && <RetryNotice message={t[failed ? "relations.failed" : "relations.partial"]} onRetry={() => void refresh()} />}
      {(query || (result?.rows.length ?? 0) > pageSize) && <SearchInput value={query} onChange={setQuery} maxLength={128}
        onPaste={event => event.stopPropagation()} aria-label={t["relations.filter"]} placeholder={t["relations.filter"]} />}
      {!manualReady && showLoader && <SkeletonRows count={2} />}
      {sections.map(source => {
        const rows = groups.get(source);
        const manual = source === "manual";
        if (!rows && (!manual || !manualReady || filter)) return null;
        return <RelationGroup key={source + ":" + terms.join(" ")} source={source} rows={rows} terms={terms}
          add={manual ? add : undefined} setUnlink={setUnlink} leave={leave} />;
      })}
      {!indexedReady && showLoader && <SkeletonRows count={2} />}
      {filter && !groups.size && !pending && !failed && <>
        <EmptyState size="card" text={t["global.empty"]} />
        {manualReady && <div className="flex justify-center">
          <Button size="xs" variant="secondary" onClick={add}><MailPlus size={14} />{t["relations.add"]}</Button>
        </div>}
      </>}
    </div>
    <RelationDialogs relations={relations} />
  </>;
}

const RelationGroup = memo(function RelationGroup({ source, rows, add, terms, leave, setUnlink }: {
  source: RelationSource;
  rows?: ObjectRelation[];
  add?: () => void;
  terms: string[];
  leave: Leave;
  setUnlink: Relations["setUnlink"];
}) {
  const { t } = useT();
  const [collapsed, setCollapsed] = useState(false);
  return <SectionCard title={t[`relations.${source}`]} count={rows?.length ?? 0} icon={icons[source]} accent={!!add}
    collapsed={collapsed} onToggle={() => setCollapsed(prev => !prev)} unmountOnExit
    headerActions={add && <SectionAddButton label={t["relations.add"]} onClick={add} />}
    bodyClassName="px-2 pb-2 pt-1">
    {rows ? <RelationRows rows={rows} setUnlink={setUnlink} leave={leave} terms={terms} /> : add && (
      <DashedCard shape="control" onClick={add} label={t["relations.emptyAdd"]} className={`mt-1 w-full ${styles.route}`}>
        <span className="flex w-full items-center justify-center gap-2 px-3 py-4 text-control text-secondary">
          <svg className={styles.trail} viewBox="0 0 72 28" fill="none" stroke="currentColor" aria-hidden>
            <circle cx="5" cy="20" r="3" />
            <path d="M9 19C44 -4 46 26 33 23S29 0 69 12" strokeDasharray="3 2" />
          </svg>
          <MailPlus size={18} className="shrink-0 text-[var(--accent-text)]" />{t["relations.emptyAdd"]}
        </span>
      </DashedCard>
    )}
  </SectionCard>;
});

export function RelationDialogs({ relations, filesOnly }: {
  relations: Relations;
  filesOnly?: boolean;
}) {
  const { t } = useT();
  const { picking, setPicking, unlink, setUnlink, relate, remove } = relations;
  return <>
    {picking && <ObjectPickerModal open filesOnly={filesOnly} close={() => setPicking(false)} title={t[filesOnly ? "relations.addMaterial" : "relations.add"]}
      confirmLabel={t["relations.add"]} onReference={uri => void relate(uri)} />}
    <ConfirmDialog open={!!unlink} title={t["relations.unlink"]} confirmLabel={t["relations.unlink"]}
      message={t["relations.confirm"].replace("{title}", unlink?.other.title ?? "")}
      onClose={() => setUnlink(undefined)} onConfirm={remove} />
  </>;
}

interface RowOptions {
  terms?: string[];
  leave?: Leave;
  setUnlink: Relations["setUnlink"];
  compact?: boolean;
}

export function RelationRows({ rows, ...options }: RowOptions & { rows: ObjectRelation[] }) {
  const [cursor, setCursor] = useState(1);
  const pages = Math.ceil(rows.length / pageSize);
  const page = Math.max(1, Math.min(cursor, pages));
  if (cursor !== page) setCursor(page);
  return <>
    {pages > 1 && <div className="flex items-center justify-end gap-1 text-caption text-secondary">
      <PageControls page={page} pages={pages} onChange={setCursor} />
    </div>}
    {rows.slice((page - 1) * pageSize, page * pageSize).map(item =>
      <RelationRow key={objectKey(item.other.ref)} item={item} {...options} />)}
  </>;
}

const RelationRow = memo(function RelationRow({ item, setUnlink, compact, leave, terms = [] }: RowOptions & { item: ObjectRelation }) {
  const actions = useObjectActions();
  const { t, lang } = useT();
  const { other, occurrences } = item;
  const Icon = objectKindIcon(other.ref.kind);
  const path = relationPath(item);
  const kind = objectKindLabel(t, other.ref.kind);
  function occurrenceSummary() {
    const locations = new Map<string, string[]>();
    for (const { field, position, display, childId } of occurrences) {
      const form = display === "inline" ? t["object.inline"] : t["object.preview"];
      const label = [t[`relations.${field}`], childId, form].filter(Boolean).join(" · ");
      const location = field === "node" ? position : t["relations.line"].replace("{line}", position);
      const group = locations.get(label);
      if (group) group.push(location);
      else locations.set(label, [location]);
    }
    return Array.from(locations, ([label, positions]) => (
      <span key={label}>{label} · {positions.join(lang === "zh" ? "、" : ", ")}</span>
    ));
  }
  const open = (split = false) => {
    const navigate = () => void actions.openTarget(other, split);
    if (leave) leave(navigate);
    else navigate();
  };
  return (
    <ItemRow multiline={!compact} onPrimaryClick={() => open()}
      tooltip={path || other.title}
      leading={
        <span className="grid h-5 shrink-0 place-items-center text-tertiary">
          <Icon size={16} />
        </span>
      }
      title={compact ? <>
        <span className="block truncate font-medium">{other.title}</span>
        <span className="block truncate text-caption text-tertiary">
          {[kind, path].filter(Boolean).join(" · ")}
        </span>
      </> : <>
        <span className="block font-medium [overflow-wrap:anywhere]"><SearchHighlight text={other.title} terms={terms} /></span>
        {path && path !== other.title && <span className="block truncate text-caption text-tertiary">
          <SearchHighlight text={path} terms={terms} />
        </span>}
        {occurrences.length > 0 && (
          <span className="mt-1 flex flex-col gap-1 text-caption tabular-nums text-tertiary [overflow-wrap:anywhere]">
            {occurrenceSummary()}
          </span>
        )}
      </>}
      trailing={!compact && <span className="shrink-0 text-caption leading-5 text-tertiary"><SearchHighlight text={kind} terms={terms} /></span>}
      menuItems={() => menuGroups(
        actions.menu(other, open, undefined, undefined, leave),
        item.pair ? [{ label: t["relations.unlink"], icon: <Unlink size={14} />, danger: true, onClick: () => setUnlink(item) }] : [],
      )} />
  );
});
