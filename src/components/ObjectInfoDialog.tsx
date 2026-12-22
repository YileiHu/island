import { useState, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { PropertiesIcon } from "../lib/objectLinks";
import { useObjectActions } from "../lib/useObjectActions";
import { useObjectRelations } from "../lib/useObjectRelations";
import type { ObjectTarget } from "../shared/models";
import Button from "./Button";
import ConfirmDialog from "./ConfirmDialog";
import Modal from "./Modal";
import { ObjectRelationsPanel, RelationRebuildButton } from "./ObjectRelations";
import SegmentedToggle from "./SegmentedToggle";

export type Fact = [string, ReactNode];

const fieldColumns = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-x-6";

export function ObjectFieldGrid({ children }: { children: ReactNode }) {
  // SettingBlock already supplies 8px above and below each field.
  return <div className={fieldColumns}>{children}</div>;
}

export function ObjectFacts({ title, facts }: { title: string; facts: Fact[] }) {
  return (
    <section className="space-y-3">
      <h3 className="text-section font-semibold text-primary">{title}</h3>
      <dl className={`${fieldColumns} gap-y-4`}>
        {facts.map(([label, value]) => value != null && value !== "" && (
          <div key={label} className="min-w-0 space-y-1">
            <dt className="text-caption text-tertiary">{label}</dt>
            <dd className="select-text text-body tabular-nums text-primary [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

interface Props {
  title: string;
  icon?: LucideIcon;
  target?: ObjectTarget;
  actions?: ReactNode;
  children: ReactNode;
  creating?: boolean;
  dirty: boolean;
  busy: boolean;
  invalid: boolean;
  close: () => void;
  save: () => Promise<void>;
}

export default function ObjectInfoDialog(props: Props) {
  const { relationScope } = useObjectActions();
  return props.target
    ? <LinkedDialog key={JSON.stringify([relationScope, props.target.ref])} {...props} target={props.target} />
    : <Dialog {...props} />;
}

function LinkedDialog(props: Props & { target: ObjectTarget }) {
  const relations = useObjectRelations(props.target);
  return <Dialog {...props} relations={relations} />;
}

function Dialog({ title, creating, icon, actions, children, dirty, busy, invalid, close, save, relations }: Props & {
  relations?: ReturnType<typeof useObjectRelations>;
}) {
  const { t } = useT();
  const [page, setPage] = useState<"basic" | "relations">("basic");
  const [continuation, setContinuation] = useState<() => void>();
  const showingLinks = page === "relations" && !!relations;
  const count = relations?.result?.rows.length;
  const subject = relations?.result?.subject;
  const heading = showingLinks && subject?.ref.kind === "task" ? subject.title : title;
  function leave(next?: () => void) {
    if (busy) return;
    const finish = () => { close(); next?.(); };
    if (!creating && dirty) setContinuation(() => finish);
    else finish();
  }
  return <>
    <Modal open size={creating ? "md" : "lg"} title={heading} icon={icon ?? PropertiesIcon} onClose={() => leave()}
      headerActions={!busy && <>
        {actions}
        {showingLinks && <RelationRebuildButton relations={relations} />}
      </>}
      footer={showingLinks && !dirty ? undefined : <>
        {showingLinks && <span className="mr-auto text-control text-muted">{t["properties.unsaved"]}</span>}
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => leave()}>{t["common.cancel"]}</Button>
        <Button variant="primary" size="sm" disabled={busy || invalid || !dirty} onClick={() => void save()}>{t["common.save"]}</Button>
      </>}>
      <div inert={busy} className="flex flex-col gap-4" onPaste={showingLinks ? relations.onPaste : undefined}>
        {relations && (
          <SegmentedToggle stretch value={page} onChange={setPage} options={[
            { value: "basic", label: t["properties.basic"] },
            { value: "relations", label: count == null ? t["relations.title"] : `${t["relations.title"]} · ${count}` },
          ]} />
        )}
        {showingLinks ? <ObjectRelationsPanel relations={relations} leave={leave} /> : children}
      </div>
    </Modal>
    <ConfirmDialog open={!!continuation} title={t["properties.leave"]} message={t["properties.discard"]} confirmLabel={t["properties.leave"]}
      onConfirm={() => continuation?.()} onClose={() => setContinuation(undefined)} />
  </>;
}
