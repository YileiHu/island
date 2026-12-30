import { useCallback, useState, type ReactNode } from "react";
import { Copy, FolderOpen, FileText, Image, Film, Headphones, Mail, Route, ReceiptText, type LucideIcon } from "lucide-react";
import { useT } from "../i18n";
import { useObjectActions } from "../lib/useObjectActions";
import { useObjectRelations } from "../lib/useObjectRelations";
import { librarySourceIcon } from "../lib/librarySources";
import type { FileObjectKind, ObjectTarget } from "../shared/models";
import { useToast } from "../lib/toast";
import SectionCard from "./SectionCard";
import { FolderPathField } from "./settings/controls";
import Spinner from "./Spinner";
import Button from "./Button";
import ConfirmDialog from "./ConfirmDialog";
import PropertyShell from "./PropertyShell";
import { ObjectRelationsPanel, RelationAddress, RelationRebuildButton } from "./ObjectRelations";
import SegmentedToggle from "./SegmentedToggle";

export type PropertyKind = FileObjectKind | "image" | "video" | "audio";
export function propertyIcon(kind: PropertyKind) {
  return kind === "image" ? Image : kind === "video" ? Film : kind === "audio" ? Headphones
    : kind === "note" ? FileText : librarySourceIcon(kind);
}

export type Fact = [string, ReactNode];

const fieldColumns = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-x-4";

export function ObjectFieldGrid({ children }: { children: ReactNode }) {
  // SettingBlock already supplies 8px above and below each field.
  return <div className={fieldColumns}>{children}</div>;
}

export function PropertyPath({ path, label, reveal, disabled, compare }: {
  path: string; label?: string; reveal?: () => Promise<unknown>; disabled?: boolean; compare?: string;
}) {
  const { t } = useT();
  const toast = useToast();
  const parts = path.split(/([\\/])/);
  const other = compare?.split(/([\\/])/);
  return <div className="space-y-2">
    <div className="text-caption text-tertiary">{label ?? t["properties.path"]}</div>
    <FolderPathField placeholder="—" value={other
      ? <span className="block select-text whitespace-normal [overflow-wrap:anywhere]">{parts.map((part, i) =>
        <span key={i} className={i % 2 === 0 && i < parts.length - 1 && other[i] !== part ? "font-semibold text-[var(--accent-text)]" : undefined}>{part}</span>)}</span>
      : path}
      actions={path && <>
        {reveal && <Button size="icon-sm" variant="ghost" disabled={disabled} title={t["menu.showInExplorer"]}
          onClick={() => void reveal().catch(() => toast(t["properties.revealFailed"], "error"))}><FolderOpen size={15} /></Button>}
        <Button size="icon-sm" variant="ghost" disabled={disabled} title={t["properties.copy"]} onClick={() => void navigator.clipboard.writeText(path)
          .then(() => toast(t["properties.copied"])).catch(() => toast(t["menu.clipboardFailed"], "error"))}><Copy size={15} /></Button>
      </>} />
  </div>;
}

export function ObjectFacts({ title, facts, summary }: { title: string; facts: Fact[]; summary?: string }) {
  const [collapsed, setCollapsed] = useState(true);
  return (
    <SectionCard title={title} icon={ReceiptText} collapsed={collapsed} unmountOnExit onToggle={() => setCollapsed(value => !value)}
      headerActions={summary && <span className="truncate text-caption tabular-nums text-tertiary" data-tooltip={summary}>{summary}</span>}
      bodyClassName="px-3 pb-4 pt-2">
      <dl className={`${fieldColumns} gap-y-4`}>
        {facts.map(([label, value]) => value != null && value !== "" && (
          <div key={label} className="min-w-0 space-y-1">
            <dt className="text-caption text-tertiary">{label}</dt>
            <dd className="select-text text-body tabular-nums text-primary [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </SectionCard>
  );
}

interface Props {
  title: string;
  kind: PropertyKind | "task";
  date?: string;
  address: ReactNode;
  icon?: LucideIcon;
  subjectName?: string;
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
  return <Dialog key={props.target && JSON.stringify([relationScope, props.target.ref])} {...props} />;
}

function Dialog({ title, kind, date, address, target, subjectName, creating, icon, actions, children, dirty, busy, invalid, close, save }: Props) {
  const { t } = useT();
  const [page, setPage] = useState<"basic" | "relations">("basic");
  const [continuation, setContinuation] = useState<() => void>();
  const showingLinks = page === "relations" && !!target;
  const relations = useObjectRelations(target, showingLinks);
  const tabs = target && <SegmentedToggle value={page} onChange={setPage} options={[
    { value: "basic", label: t["properties.basic"], icon: Mail },
    { value: "relations", label: t["relations.title"], icon: Route },
  ]} />;
  const leave = useCallback((next?: () => void) => {
    if (busy) return;
    const finish = () => { close(); next?.(); };
    if (!creating && dirty) setContinuation(() => finish);
    else finish();
  }, [busy, close, creating, dirty]);
  return <>
    <PropertyShell creating={creating} title={title} icon={icon} close={() => leave()} busy={busy}
      kind={kind} date={date} links={showingLinks ? relations.manualCount : undefined}
      address={showingLinks ? <RelationAddress relations={relations} name={subjectName} /> : address}
      onPaste={showingLinks && !busy ? relations.onPaste : undefined}
      tabs={tabs && <div className="flex" inert={busy}>{tabs}</div>}
      actions={(actions || showingLinks) && <div className="flex items-center gap-1" inert={busy}>
        {actions}
        {showingLinks && <RelationRebuildButton relations={relations} />}
      </div>}
      footer={showingLinks && !dirty ? undefined : <>
        {!creating && dirty && <span className="mr-auto text-caption text-[var(--accent-text)]">{t["properties.unsaved"]}</span>}
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => leave()}>{t["common.cancel"]}</Button>
        <Button variant="primary" size="sm" disabled={busy || invalid || !dirty} onClick={() => void save()}>{busy && <Spinner />}{t["common.save"]}</Button>
      </>}>
      {showingLinks ? <ObjectRelationsPanel relations={relations} leave={leave} /> : children}
    </PropertyShell>
    <ConfirmDialog open={!!continuation} title={t["properties.leave"]} message={t["properties.discard"]} confirmLabel={t["properties.leave"]}
      onConfirm={() => continuation?.()} onClose={() => setContinuation(undefined)} />
  </>;
}
