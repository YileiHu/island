import { useState } from "react";
import { ChevronDown, ChevronRight, Network, Plus, RefreshCw, Unlink } from "lucide-react";
import { useT } from "../i18n";
import type { ObjectRelation, ObjectTarget, RelationSource } from "../shared/models";
import { parseObjectUri } from "../lib/objectLinks";
import { toRelativePath } from "../lib/paths";
import { objectKey, objectKindIcon, objectKindLabel } from "../lib/objects";
import { useObjectActions } from "../lib/useObjectActions";
import { useObjectRelations } from "../lib/useObjectRelations";
import Badge from "./Badge";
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
  const { result, failed, pending, refresh, setPicking, setUnlink, relate } = relations;
  const [collapsed, setCollapsed] = useState<Partial<Record<RelationSource, boolean>>>({});
  const close = () => actions.showRelations(null);

  const SubjectIcon = result ? objectKindIcon(result.subject.ref.kind) : Network;
  const summary = result
    ? sections.map(source => ({ source, count: result.rows.filter(item => item.source === source).length }))
      .filter(item => item.count > 0)
      .map(item => `${t[`relations.${item.source}`]} ${item.count}`)
      .join(" · ")
    : "";

  return <>
    <Modal open onClose={close} icon={Network} title={t["relations.title"]} size="lg" width="680px"
      headerActions={
        <Button variant="ghost" size="icon-sm" disabled={pending} title={t["relations.rebuild"]}
          onClick={() => void refresh(true)}>
          <RefreshCw size={16} />
        </Button>
      }
      footer={
        <Button size="sm" disabled={!result} onClick={() => result && void actions.relatedTask(result.subject)}>{t["relations.task"]}</Button>
      }>
      <div className="space-y-4"
        onPaste={event => {
          const uri = event.clipboardData.getData("text/plain").trim();
          if (parseObjectUri(uri)) { event.preventDefault(); void relate(uri); }
        }}>
        {failed && <RetryNotice message={t["relations.failed"]} onRetry={() => void refresh()} />}
        {!result && pending && <SkeletonRows />}
        {result && <>
          <SectionCard showHeader={false} title={t["relations.title"]} bodyClassName="p-3">
            <div className="flex items-center gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-hover text-tertiary">
                <SubjectIcon size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="break-words text-body font-medium text-primary">{result.subject.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-tertiary">
                  <Badge variant="outline">{objectKindLabel(t, result.subject.ref.kind)}</Badge>
                  <span className="tabular-nums">{t["relations.total"].replace("{count}", String(result.rows.length))}</span>
                  {summary && <span className="tabular-nums">{summary}</span>}
                </div>
              </div>
              {pending && <Spinner />}
            </div>
          </SectionCard>
          {result.incomplete && <RetryNotice message={t["relations.partial"]} onRetry={() => void refresh()} />}
          <div className="space-y-4">
            {sections.map(source => {
              const rows = result.rows.filter(item => item.source === source);
              if (!rows.length && source !== "manual") return null;
              const isCollapsed = !!collapsed[source];
              return <section key={source}>
                <div className="flex items-center gap-1 px-2 pb-1">
                  <Button variant="ghost" size="icon-xs" aria-expanded={!isCollapsed}
                    title={isCollapsed ? t["relations.expandGroup"] : t["relations.collapseGroup"]}
                    onClick={() => setCollapsed(prev => ({ ...prev, [source]: !isCollapsed }))}>
                    {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                  </Button>
                  <h3 className="min-w-0 truncate text-control font-medium text-secondary">
                    {t[`relations.${source}`]}
                  </h3>
                  <span className="shrink-0 text-caption tabular-nums text-tertiary">{rows.length}</span>
                  {source === "manual" && (
                    <span className="ml-auto">
                      <SectionAddButton label={t["relations.add"]} onClick={() => setPicking(true)} />
                    </span>
                  )}
                </div>
                {!isCollapsed && (rows.length ? rows.map(item => <RelationRow key={objectKey(item.other.ref)} item={item} setUnlink={setUnlink} />) : (
                  <DashedCard shape="control" onClick={() => setPicking(true)} label={t["relations.emptyAdd"]} className="w-full">
                    <span className="flex w-full items-center justify-center gap-1.5 px-3 py-3 text-control text-tertiary">
                      <Plus size={14} />
                      {t["relations.emptyAdd"]}
                    </span>
                  </DashedCard>
                ))}
              </section>;
            })}
          </div>
          <p className="px-2 text-caption text-muted">{t["relations.hint"]}</p>
        </>}
      </div>
    </Modal>
    <RelationDialogs relations={relations} />
  </>;
}

export function RelationDialogs({ relations, filesOnly }: {
  relations: ReturnType<typeof useObjectRelations>;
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

export function RelationRow({ item, setUnlink, compact }: {
  item: ObjectRelation;
  setUnlink: (item: ObjectRelation) => void;
  compact?: boolean;
}) {
  const actions = useObjectActions();
  const { t } = useT();
  function occurrenceText(item: ObjectRelation["occurrences"][number]) {
    const { field, position, display } = item;
    const location = field === "node" ? position : t["relations.line"].replace("{line}", position);
    const form = display === "binding" ? t["relations.binding"]
      : display === "inline" ? t["object.inline"] : t["object.preview"];
    return [t[`relations.${field}`], item.childId, location, form].filter(Boolean).join(" · ");
  }

  const { other, occurrences } = item;
  const Icon = objectKindIcon(other.ref.kind);
  const path = other.hint ? toRelativePath(other.hint.path, other.hint.root) : "";
  const open = (split = false) => {
    actions.showRelations(null);
    void actions.openTarget(other, split);
  };
  return (
    <ItemRow multiline={!compact} onPrimaryClick={() => open()}
      tooltip={compact && path ? path : other.title}
      leading={
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-control bg-hover text-tertiary">
          <Icon size={14} />
        </span>
      }
      title={compact ? <>
        <span className="block truncate font-medium">{other.title}</span>
        <span className="block truncate text-caption text-tertiary">
          {[objectKindLabel(t, other.ref.kind), path].filter(Boolean).join(" · ")}
        </span>
      </> : <>
        <span className="block break-words font-medium">{other.title}</span>
        {path && <span className="mt-0.5 block truncate text-caption text-muted">{path}</span>}
        {occurrences.length > 0 && (
          <span className="mt-1 flex flex-col gap-0.5">
            {occurrences.map((occurrence, index) => (
              <span key={index} className="flex items-start gap-1.5 text-caption tabular-nums text-muted">
                <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
                <span className="min-w-0 break-words">{occurrenceText(occurrence)}</span>
              </span>
            ))}
          </span>
        )}
      </>}
      trailing={!compact && <Badge variant="outline" className="mt-0.5 shrink-0">{objectKindLabel(t, other.ref.kind)}</Badge>}
      menuItems={[
        ...actions.menu(other, open),
        ...(item.pair ? [{ label: t["relations.unlink"], icon: <Unlink size={14} />, danger: true, onClick: () => setUnlink(item) }] : []),
      ]} />
  );
}
