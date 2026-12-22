import { useState } from "react";
import { Plus, RefreshCw, Unlink } from "lucide-react";
import { PropertiesIcon } from "../lib/objectLinks";
import { useT } from "../i18n";
import type { ObjectRelation, ObjectTarget, RelationSource } from "../shared/models";
import { tagColor } from "../lib/colors";
import { menuGroups } from "../lib/menuGroups";
import { toRelativePath } from "../lib/paths";
import { objectKey, objectKindIcon, objectKindLabel } from "../lib/objects";
import { useObjectActions } from "../lib/useObjectActions";
import { useObjectRelations } from "../lib/useObjectRelations";
import Button from "./Button";
import ConfirmDialog from "./ConfirmDialog";
import DashedCard from "./DashedCard";
import ItemRow from "./ItemRow";
import Modal from "./Modal";
import { ObjectPickerModal } from "./ObjectPicker";
import RetryNotice from "./RetryNotice";
import SectionAddButton from "./SectionAddButton";
import SectionCard from "./SectionCard";
import { SkeletonRows } from "./Skeleton";
import Spinner from "./Spinner";

const sections: RelationSource[] = ["manual", "parent", "child", "outgoing", "incoming"];

export default function ObjectRelations({ target }: { target: ObjectTarget }) {
  const actions = useObjectActions();
  const { t } = useT();
  const relations = useObjectRelations(target);
  const close = () => actions.showRelations(null);
  return <Modal open onClose={close} icon={PropertiesIcon} title={relations.result?.subject.title || t["properties.open"]} size="lg"
    headerActions={<RelationRebuildButton relations={relations} />}>
    <div className="space-y-4" onPaste={relations.onPaste}>
      {relations.result && <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-section font-semibold text-primary">{t["relations.title"]}</h3>
        <span className="text-caption tabular-nums text-tertiary">
          {t["relations.total"].replace("{count}", String(relations.result.rows.length))}
        </span>
      </div>}
      <ObjectRelationsPanel relations={relations} leave={next => { close(); next(); }} />
    </div>
  </Modal>;
}

type Leave = (next: () => void) => void;
type Relations = ReturnType<typeof useObjectRelations>;

export function RelationRebuildButton({ relations }: { relations: Relations }) {
  const { t } = useT();
  if (!relations.result) return null;
  return (
    <Button variant="ghost" size="icon-sm" disabled={relations.pending}
      title={t["relations.rebuild"]} onClick={() => void relations.refresh(true)}>
      {relations.pending ? <Spinner /> : <RefreshCw size={16} />}
    </Button>
  );
}

export function ObjectRelationsPanel({ relations, leave }: { relations: Relations; leave: Leave }) {
  const { t } = useT();
  const { result, failed, pending, refresh, setPicking, setUnlink } = relations;
  const [collapsed, setCollapsed] = useState<Partial<Record<RelationSource, boolean>>>({});
  const add = () => setPicking(true);
  return <>
    <div className="space-y-3">
      {failed && <RetryNotice message={t["relations.failed"]} onRetry={() => void refresh()} />}
      {!result && pending && <SkeletonRows />}
      {result && <>
        {result.incomplete && <RetryNotice message={t["relations.partial"]} onRetry={() => void refresh()} />}
        {sections.map(source => {
          const rows = result.rows.filter(item => item.source === source);
          const manual = source === "manual";
          if (!rows.length && !manual) return null;
          return (
            <SectionCard key={source} title={t[`relations.${source}`]} count={rows.length}
              tintColor={manual ? tagColor("teal") : undefined}
              collapsed={collapsed[source]}
              onToggle={() => setCollapsed(prev => ({ ...prev, [source]: !prev[source] }))}
              headerActions={manual && <SectionAddButton label={t["relations.add"]} onClick={add} />}
              bodyClassName={manual ? "px-3 py-2" : "px-3 pb-2"}>
              {rows.length ? rows.map(item => (
                <RelationRow key={objectKey(item.other.ref)} item={item} setUnlink={setUnlink} leave={leave} />
              )) : (
                <DashedCard shape="control" onClick={add} label={t["relations.emptyAdd"]} className="w-full">
                  <span className="flex w-full items-center justify-center gap-2 px-3 py-2 text-control text-tertiary">
                    <Plus size={14} />
                    {t["relations.emptyAdd"]}
                  </span>
                </DashedCard>
              )}
            </SectionCard>
          );
        })}
      </>}
    </div>
    <RelationDialogs relations={relations} />
  </>;
}

export function RelationDialogs({ relations, filesOnly }: {
  relations: Relations;
  filesOnly?: boolean;
}) {
  const { t } = useT();
  const { picking, setPicking, unlink, setUnlink, relate, remove } = relations;
  return <>
    {picking && <ObjectPickerModal open filesOnly={filesOnly} close={() => setPicking(false)} title={t[filesOnly ? "relations.addMaterial" : "relations.add"]}
      onReference={uri => void relate(uri)} />}
    <ConfirmDialog open={!!unlink} title={t["relations.unlink"]} confirmLabel={t["relations.unlink"]}
      message={t["relations.confirm"].replace("{title}", unlink?.other.title ?? "")}
      onClose={() => setUnlink(undefined)} onConfirm={remove} />
  </>;
}

export function RelationRow({ item, setUnlink, compact, leave }: {
  leave?: Leave;
  item: ObjectRelation;
  setUnlink: (item: ObjectRelation) => void;
  compact?: boolean;
}) {
  const actions = useObjectActions();
  const { t, lang } = useT();
  const { other, occurrences } = item;
  const Icon = objectKindIcon(other.ref.kind);
  const path = other.hint ? toRelativePath(other.hint.path, other.hint.root) : "";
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
        <span className="block font-medium [overflow-wrap:anywhere]">{other.title}</span>
        {occurrences.length > 0 && (
          <span className="mt-1 flex flex-col gap-1 text-caption tabular-nums text-tertiary [overflow-wrap:anywhere]">
            {occurrenceSummary()}
          </span>
        )}
      </>}
      trailing={!compact && <span className="shrink-0 text-caption leading-5 text-tertiary">{kind}</span>}
      menuItems={menuGroups(
        actions.menu(other, open, undefined, undefined, leave),
        item.pair ? [{ label: t["relations.unlink"], icon: <Unlink size={14} />, danger: true, onClick: () => setUnlink(item) }] : [],
      )} />
  );
}
