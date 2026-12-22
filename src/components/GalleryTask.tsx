import { ChevronDown, ChevronRight, FolderOpen, X, FileSearch, Trash2 } from "lucide-react";
import { useMultiSelect } from "../lib/useMultiSelect";
import { selectionEdgeAt } from "../lib/selectionEdge";
import BatchActionBar from "./BatchActionBar";
import SelectModeButton from "./SelectModeButton";
import Spinner from "./Spinner";
import ConfirmDialog from "./ConfirmDialog";
import { useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { formatFileSize } from "../lib/format";
import { useToast } from "../lib/toast";
import { useGalleryTask, type useGalleryImport, type MediaCall } from "../lib/useGalleryTask";
import type { GalleryProgress, GalleryResult } from "../shared/models";
import Button from "./Button";
import ItemRow from "./ItemRow";
import Modal from "./Modal";
import ImportProgress from "./ImportProgress";
import { SettingRow } from "./settings/controls";

export function GalleryVerification({ session, disabled, onBusy }: {
  session: string; disabled: boolean; onBusy: (busy: boolean) => void;
}) {
  const { t } = useT();
  const { blocked, phase, execute, progress, running, call, setProgress } = useGalleryTask(session);
  const [maintaining, setMaintaining] = useState(false);
  const [dismissed, setDismissed] = useState<string>();
  useEffect(() => { onBusy(blocked || maintaining); }, [blocked, maintaining, onBusy]);
  const verifying = progress?.task === "verify";
  return <>
    <SettingRow label={t["gallery.verify"]} description={t["gallery.verifyHint"]}>
      <Button size="sm" variant="soft" disabled={disabled || blocked || maintaining} onClick={() => void execute({ op: "verify" })}>
        {phase === "verifying" ? t["gallery.phase.verifying"] : t["gallery.checkFiles"]}
      </Button>
    </SettingRow>
    {progress && progress.job !== dismissed && (verifying || running || phase === "ready") &&
      <div className="space-y-2 pb-3 text-control text-secondary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div role="status" className="min-w-0 flex-1 tabular-nums">
            {maintaining ? <p className="flex items-center gap-2"><Spinner />{t["gallery.maintaining"]}</p>
              : <p>{phase === "ready" ? t["gallery.pendingImport"] : t[`gallery.phase.${progress.phase}`]}</p>}
            {verifying && <p>{t["gallery.verified"].replace("{processed}", String(progress.processed))
              .replace("{total}", String(progress.total)).replace("{failed}", String(progress.failed))}</p>}
          </div>
          {running || phase === "ready"
            ? <Button variant="soft" onClick={() => void execute({ op: "cancel", job: progress.job })}>{t["common.cancel"]}</Button>
            : <Button size="icon-sm" variant="ghost" disabled={maintaining} title={t["common.close"]} aria-label={t["common.close"]}
              onClick={() => setDismissed(progress.job)}><X size={15} /></Button>}
        </div>
        {verifying && !running && progress.failed > 0 && <FailureReport key={progress.job} job={progress.job} call={call}
          update={setProgress} busy={maintaining} onBusy={setMaintaining} />}
      </div>}
  </>;
}

export default function GalleryTask({ task, collection }: {
  task: ReturnType<typeof useGalleryImport>; collection?: { id: string; name: string } | null;
}) {
  const { t } = useT();
  const { call, execute, progress, running, busy, mode, present } = task;
  if (!progress || progress.task !== "import") return null;
  const { job, phase } = progress;
  const ready = phase === "ready";
  const copying = phase === "copying";
  const close = () => {
    if (copying) return present({ job, mode: "background" });
    if (ready || phase === "scanning") void execute({ op: "cancel", job });
    present({ job, mode: "dismissed" });
  };

  return <Modal open={!mode} size="md" icon={FolderOpen} title={t["gallery.importMedia"]}
    onClose={close} closeOnBackdrop={false}
    footer={ready ? <>
      <Button variant="secondary" onClick={close}>{t["common.cancel"]}</Button>
      <Button disabled={busy} onClick={() => void execute({ op: "start", job, collection: collection?.id })}>
        {t["gallery.start"]}
      </Button>
    </> : copying ? <>
      <Button variant="secondary" onClick={() => void execute({ op: "cancel", job })}>{t["gallery.stop"]}</Button>
      <Button onClick={close}>{t["gallery.background"]}</Button>
    </> : <Button variant={running ? "secondary" : "primary"} onClick={close}>
      {t[running ? "common.cancel" : "common.close"]}
    </Button>}>
    <div className="space-y-4 text-control text-secondary">
      <ImportStatus progress={progress} destination={collection?.name ?? t["gallery.allMedia"]} />
      {!running && progress.failed > 0 && <FailureReport key={job + phase} job={job} call={call} />}
    </div>
  </Modal>;
}

function ImportStatus({ progress: p, destination }: { progress: GalleryProgress; destination: string }) {
  const { t } = useT();
  const scanning = p.phase === "scanning";
  const ready = p.phase === "ready";
  const percent = p.phase === "done" ? 100 : Math.min(99, Math.floor((p.importFraction ?? 0) * 100));
  const headline = ready ? t["gallery.destination"].replace("{name}", () => destination)
    : !p.total && p.phase === "done" ? t["gallery.noCandidates"] : t[`gallery.phase.${p.phase}`];
  const showBar = scanning || (p.importFraction !== undefined && p.total > 0);
  return <>
    <div className="space-y-2.5 tabular-nums">
      <ImportProgress headline={headline} progress={showBar ? scanning ? null : percent : undefined} />
      {scanning ? <p>{t["gallery.found"].replace("{count}", String(p.total))}</p> : ready ?
        <dl className="space-y-2">
          {([
            [t["gallery.foundCount"], String(p.total)],
            [t["gallery.estimatedSize"], formatFileSize(p.bytes)],
            [t["gallery.availableSpace"], formatFileSize(p.free)],
          ]).map(([label, value]) => <div key={label} className="flex justify-between gap-4">
            <dt>{label}</dt><dd className="font-medium text-primary">{value}</dd>
          </div>)}
        </dl> : showBar && <p>{t["gallery.processed"].replace("{processed}", String(p.processed))
          .replace("{total}", String(p.total)).replace("{size}", formatFileSize(p.importedBytes))}</p>}
      {!scanning && !ready && <p>{t["gallery.summary"].replace("{imported}", String(p.imported))
        .replace("{repaired}", String(p.repaired))
        .replace("{duplicates}", String(p.duplicates)).replace("{skipped}", String(p.skipped)).replace("{failed}", String(p.failed))}</p>}
      {p.skipped > 0 && <p>{t["gallery.skipReasons"].replace("{hidden}", String(p.skippedBy.hidden))
        .replace("{link}", String(p.skippedBy.link)).replace("{unsupported}", String(p.skippedBy.unsupported))}</p>}
    </div>
    {ready && p.bytes > p.free && <p className="text-danger">{t["gallery.lowSpace"]}</p>}
    {(ready || p.duplicates > 0) && <p className="text-caption leading-relaxed text-tertiary">
      {t[ready ? "gallery.copyHint" : "gallery.keepCollection"]}
    </p>}
  </>;
}

function FailureReport({ job, call, update, busy, onBusy }: { job: string; call: MediaCall;
  update?: (progress: GalleryProgress) => void; busy?: boolean; onBusy?: (value: boolean) => void }) {
  const { t } = useT();
  const toast = useToast();
  const [report, setReport] = useState<GalleryResult["failures"]>();
  const [page, setPage] = useState(1);
  const [forget, setForget] = useState<string[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const rowKeys = report?.rows.map(row => row.reason === "missing" && row.assetId || "") ?? [];
  const keys = rowKeys.filter(Boolean);
  const selection = useMultiSelect({ keys, scopeKey: job + ":" + page, containerRef });
  const request = useRef(0);
  async function load(next: number) {
    const id = ++request.current;
    try {
      const result = await call({ op: "failures", job, page: next });
      if (id !== request.current) return;
      setReport(result.failures);
      setPage(next);
    } catch { if (id === request.current) toast(t["gallery.operationFailed"], "error"); }
  }
  async function maintain(op: "repair" | "forget", ids: string[]) {
    if (busy || !ids.length) return;
    onBusy?.(true);
    try {
      const { completed, progress } = await call({ op, job, ids });
      if (!completed || !progress) return;
      selection.exit();
      update?.(progress);
      if (progress.failed) await load(Math.min(page, Math.ceil(progress.failed / 50)));
      toast(t[completed.length === ids.length ? "gallery.handled" : "gallery.unresolved"]
        .replace("{count}", String(completed.length)).replace("{total}", String(ids.length)),
        completed.length === ids.length ? "success" : "error");
    } catch { toast(t["gallery.operationFailed"], "error"); }
    finally { onBusy?.(false); }
  }
  return <>
    <Button size="xs" variant="ghost" disabled={busy} aria-expanded={!!report} onClick={() => {
      selection.exit();
      if (report) setReport(undefined);
      else void load(1);
    }}>
      {report ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{t["gallery.failures"]}
    </Button>
    {report && <>
      <p className="text-caption text-tertiary">{t["gallery.reportHint"]}</p>
      <div ref={containerRef} tabIndex={-1} inert={busy} className="relative">
        {keys.length > 0 && <div className="flex items-center gap-2">
          <p className="flex-1 text-caption">{t["gallery.repairHint"]}</p>
          <SelectModeButton active={selection.active} onToggle={selection.active ? selection.exit : selection.enter} />
        </div>}
        <GalleryPagination page={page} pages={report.pages} load={load} />
        {report.rows.map(({ name, reason, assetId }, i) => {
          const id = reason === "missing" && assetId;
          const checked = !!id && selection.isSelected(id);
          return <ItemRow key={assetId ?? i} title={name} tooltip={name} meta={t[`gallery.failure.${reason}`]}
            selectable={!!id && selection.active} checked={checked} selected={checked}
            selectionEdge={selectionEdgeAt(rowKeys, i, selection.selected) ?? undefined}
            onPrimaryClick={id ? event => selection.active ? selection.toggle(id, event) : void maintain("repair", [id]) : undefined}
            menuItems={id && !selection.active ? [
              { label: t["gallery.repair"], icon: <FileSearch size={14} />, onClick: () => void maintain("repair", [id]) },
              { label: t["gallery.forget"], icon: <Trash2 size={14} />, danger: true, onClick: () => setForget([id]) },
            ] : undefined} />;
        })}
        <div className={selection.active ? "sticky bottom-0 h-16" : "h-0"}>
          <BatchActionBar active={selection.active} selectedCount={selection.count} onExit={selection.exit}
            onSelectAll={selection.selectAll} selectAllLabel={t["batch.selectPage"]}
            onDeselectAll={selection.allSelected ? selection.clear : undefined}
            actions={[
              { key: "repair", label: t["gallery.repair"], icon: FileSearch, onClick: () => void maintain("repair", [...selection.selected]) },
              { key: "forget", label: t["gallery.forget"], icon: Trash2, variant: "ghost-danger", onClick: () => setForget([...selection.selected]) },
            ]} />
        </div>
      </div>
      <ConfirmDialog open={forget.length > 0} title={t["gallery.forget"]} confirmLabel={t["gallery.forget"]}
        message={t["gallery.forgetConfirm"].replace("{count}", String(forget.length))}
        onClose={() => setForget([])} onConfirm={() => maintain("forget", forget)} />
    </>}
  </>;
}

function GalleryPagination({ page, pages, load }: { page: number; pages: number; load: (page: number) => void }) {
  const { t } = useT();
  if (pages <= 1) return null;
  return <div className="flex items-center justify-center gap-3 py-2 text-control">
    <Button size="sm" variant="ghost" disabled={page === 1} onClick={() => load(page - 1)}>{t["pdf.reader.previous"]}</Button>
    {page} / {pages}
    <Button size="sm" variant="ghost" disabled={page === pages} onClick={() => load(page + 1)}>{t["pdf.reader.next"]}</Button>
  </div>;
}
