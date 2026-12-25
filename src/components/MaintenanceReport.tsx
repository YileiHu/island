import { useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { FileWarning, Trash2, Link2, RefreshCw, Info } from "lucide-react";
import { useT } from "../i18n";
import { menuGroups } from "../lib/menuGroups";
import { useMultiSelect } from "../lib/useMultiSelect";
import { selectionEdgeAt } from "../lib/selectionEdge";
import type { MaintenanceIssue } from "../shared/models";
import Button from "./Button";
import BatchActionBar from "./BatchActionBar";
import SelectModeButton from "./SelectModeButton";
import ItemRow from "./ItemRow";
import Modal from "./Modal";
import PageControls from "./PageControls";
import DataIssueIndicator, { DataIssueDetails, IssueHint } from "./DataIssueIndicator";
import { FolderPathField, SettingBlock } from "./settings/controls";

export interface ReportRow extends MaintenanceIssue {
  title?: string;
  icon?: LucideIcon;
  detail?: string;
  candidate?: string;
  remove?: () => void;
  relink?: () => void;
  inspect?: () => void;
  retry?: () => void;
  scope?: string;
}

export function useIssueMenu() {
  const { t } = useT();
  return (row: ReportRow) => {
    const actions = [
      ...(row.inspect ? [{ label: t["maintenance.details"], icon: <Info size={14} />, onClick: row.inspect }] : []),
      ...(row.retry ? [{ label: t["maintenance.recheck"], icon: <RefreshCw size={14} />, onClick: row.retry }] : []),
      ...(row.relink ? [{ label: t["maintenance.relink"], icon: <Link2 size={14} />, onClick: row.relink }] : []),
    ];
    const danger = row.remove ? [{ label: t["maintenance.remove"], icon: <Trash2 size={14} />, danger: true, onClick: row.remove }] : [];
    return menuGroups(actions, [], [], danger);
  };
}

export function ReportDetails({ row, close }: { row: ReportRow; close: () => void }) {
  const { t } = useT();
  return <DataIssueDetails reason={row.reason} title={row.title ?? row.name} icon={row.icon} onClose={close}
    recheck={row.retry && (() => { close(); row.retry?.(); })}
    actions={row.relink && <Button size="sm" onClick={() => { close(); row.relink?.(); }}>{t["maintenance.relink"]}</Button>}>
    <IssueHint reason={row.reason} hint={t[row.scope !== undefined ? (row.remove ? "maintenance.restore" : "maintenance.scopeFailed") : "maintenance.inspectHint"]}/>
    <SettingBlock label={row.detail || t["properties.path"]}><FolderPathField value={row.name} placeholder="—" /></SettingBlock>
    {row.candidate && <SettingBlock label={t["maintenance.candidate"]}>
      <FolderPathField value={row.candidate} placeholder="—" /></SettingBlock>}
  </DataIssueDetails>;
}

export default function MaintenanceReport({ rows, onClose, retry, busy, title, hint, remove, retryScopes }: {
  rows: ReportRow[]; onClose: () => void; retry?: () => void; busy?: boolean; title?: string; hint?: string;
  remove?: (indices: number[]) => void;
  retryScopes?: (roots: string[]) => void;
}) {
  const { t } = useT();
  const menu = useIssueMenu();
  const [detail, setDetail] = useState<ReportRow>();
  const [requested, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / 30));
  const page = Math.min(requested, pages);
  const start = (page - 1) * 30;
  const visible = rows.slice(start, start + 30);
  const containerRef = useRef<HTMLDivElement>(null);
  const keys = visible.map(row => JSON.stringify([row.scope, row.name]));
  const selection = useMultiSelect({ keys, scopeKey: String(page), containerRef });
  const picked = keys.flatMap((key, i) => selection.isSelected(key) ? [i + start] : []);
  const allowRemoval = remove && picked.length > 0 && picked.every(i => rows[i].remove && rows[i].scope === rows[picked[0]].scope);
  const hasFooter = (selection.active && !!retry) || (!!remove && (selection.active || visible.length > 1)) || pages > 1 || !!retry;
  return <>
    <Modal open size="lg" icon={FileWarning} title={(title ?? t["maintenance.report"]) + " · " + rows.length}
      onClose={onClose} footer={hasFooter ? <>
        {selection.active && retry && <div className="relative h-12 w-full">
          <BatchActionBar active={selection.active && !busy} selectedCount={picked.length}
            actions={[{ key: "retry", label: t["maintenance.recheck"], icon: RefreshCw, onClick: () => retryScopes?.([...new Set(picked.map(i => rows[i].scope!))]) },
              ...(allowRemoval ? [{ key: "remove", label: t["maintenance.remove"], icon: Trash2,
                variant: "ghost-danger" as const, onClick: () => remove?.(picked) }] : [])]}
            selectAllLabel={pages > 1 ? t["batch.selectPage"] : undefined} onSelectAll={selection.selectAll} onDeselectAll={selection.allSelected ? selection.clear : undefined}
            onExit={selection.exit} />
        </div>}
        {remove && (selection.active || visible.length > 1) && <SelectModeButton active={selection.active} disabled={busy}
          onToggle={selection.active ? selection.exit : selection.enter} />}
        <PageControls page={page} pages={pages} onChange={setPage} disabled={busy} />
        {retry && <Button size="sm" variant="secondary" disabled={busy} onClick={retry}>{t["maintenance.recheck"]}</Button>}
      </> : undefined}>
      {hint && <p role="status" className="mb-3 text-control leading-relaxed text-secondary">{hint}</p>}
      <div ref={containerRef} inert={busy} tabIndex={-1} className="focus:outline-none">
        {visible.map((row, i) => {
          const inspect = row.inspect ?? (() => setDetail(row));
          return <ItemRow key={i + keys[i]} tooltip={row.name} multiline
            title={<span className="break-all">{row.name}
              {row.detail && <span className="block text-caption text-secondary">{row.detail}</span>}
              {row.candidate && <span className="block text-caption text-secondary">{t["maintenance.candidate"]} {row.candidate}</span>}
            </span>}
            selectable={selection.active} checked={selection.isSelected(keys[i])} selected={selection.isSelected(keys[i])}
            selectionEdge={selectionEdgeAt(keys, i, selection.selected) ?? undefined}
            onPrimaryClick={event => selection.active ? selection.toggle(keys[i], event) : inspect()}
            menuItems={selection.active ? undefined : menu({ ...row, inspect })}
            meta={<DataIssueIndicator reason={row.reason} />} />;
        })}
      </div>

    </Modal>
    {detail && <ReportDetails row={detail} close={() => setDetail(undefined)} />}
  </>;
}
