import { ChevronDown, ChevronRight, FolderOpen, ShieldCheck, X } from "lucide-react";
import { useRef, useState, useEffect } from "react";
import { useT } from "../i18n";
import { formatFileSize } from "../lib/format";
import { useToast } from "../lib/toast";
import { useGalleryTask, type useGalleryImport, type MediaCall } from "../lib/useGalleryTask";
import { useWorkspace } from "../lib/workspace/WorkspaceProvider";
import type { GalleryProgress, GalleryResult, GalleryState } from "../shared/models";
import Button from "./Button";
import DataIssueIndicator from "./DataIssueIndicator";
import ItemRow from "./ItemRow";
import Modal from "./Modal";
import PageControls from "./PageControls";
import ImportProgress from "./ImportProgress";
import { SettingRow } from "./settings/controls";

export function GalleryVerification({ session, state, disabled, onBusy }: {
  session: string; state: GalleryState; disabled: boolean; onBusy: (busy: boolean) => void;
}) {
  const { t, lang } = useT();
  const { setLibrary, showModule } = useWorkspace();
  const { blocked, phase, execute, progress, running } = useGalleryTask(session);
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string>();
  useEffect(() => { onBusy(blocked); }, [blocked, onBusy]);
  useEffect(() => () => onBusy(false), [onBusy]);
  const last = state.lastVerification;
  const issues = state.issueCount ?? 0;
  const verifying = progress?.task === "verify";
  const active = verifying && running;
  const openGallery = (issuesFor?: string) => {
    setOpen(false);
    showModule("library", () => setLibrary({ kind: "gallery", issuesFor }));
  };
  return <>
    <SettingRow label={t["gallery.verify"]} description={t["gallery.verifyHint"]}>
      <Button variant="soft" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
        {t["gallery.verifyAction"]}
      </Button>
    </SettingRow>
    <Modal open={open} onClose={() => setOpen(false)} title={t["gallery.verifyAction"]}
      icon={ShieldCheck} size="lg" footer={active ? <>
        <Button variant="secondary" size="sm" onClick={() => void execute({ op: "cancel", job: progress?.job ?? "" })}>
          {t["gallery.stopCheck"]}
        </Button>
        <Button size="sm" onClick={() => setOpen(false)}>{t["gallery.background"]}</Button>
      </> : <>
        {issues > 0 && <Button variant="ghost" size="sm" disabled={disabled}
          onClick={() => openGallery(state.registration?.galleryId)}>
          {t["gallery.viewIssues"].replace("{count}", String(issues))}
        </Button>}
        <Button size="sm" disabled={disabled || blocked || state.taskActive}
          onClick={() => void execute({ op: "verify" })}>{t["gallery.checkFiles"]}</Button>
      </>}>
      <div className="space-y-4 text-control text-secondary">
        <p className="text-body text-secondary">{t["gallery.verifyDetail"]}</p>
        <div className="space-y-1 tabular-nums">
          <p>{last ? t["gallery.lastCheck"].replace("{time}", new Date(last.completedAt).toLocaleString(lang))
            : t["gallery.neverChecked"]}</p>
          {last && <p>{t["gallery.lastResult"].replace("{total}", String(last.total))
            .replace("{size}", formatFileSize(last.bytes)).replace("{failed}", String(last.failed))}</p>}
          {state.healthSaveFailed && <p role="alert" className="text-danger">{t["gallery.healthSaveFailed"]}</p>}
        </div>
        {progress && progress.job !== dismissed && (active || phase === "ready" || running || (verifying && phase === "cancelled")) &&
          <div role="status" className="space-y-2 tabular-nums">
            {active ? <>
              <ImportProgress headline={t["gallery.phase.verifying"]} progress={progress.bytes
                ? Math.min(99, Math.floor(100 * (progress.verificationFraction ?? 0))) : null} />
              <p>{t["gallery.verified"].replace("{processed}", String(progress.processed))
                .replace("{total}", String(progress.total)).replace("{failed}", String(progress.failed))}</p>
              <p>{t["gallery.readBytes"].replace("{read}", formatFileSize(progress.verifiedBytes ?? 0))
                .replace("{size}", formatFileSize(progress.bytes))}</p>
            </> : <div className="flex items-center gap-2">
              <p>{t[verifying ? "gallery.verifyCancelled" : "gallery.waitImport"]}</p>
              {verifying && <Button size="icon-sm" variant="ghost" title={t["common.close"]} aria-label={t["common.close"]}
                onClick={() => setDismissed(progress.job)}><X size={15} /></Button>}
            </div>}
          </div>}
      </div>
    </Modal>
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

function FailureReport({ job, call }: { job: string; call: MediaCall }) {
  const { t } = useT();
  const toast = useToast();
  const [report, setReport] = useState<GalleryResult["failures"]>();
  const [page, setPage] = useState(1);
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
  return <>
    <Button size="xs" variant="ghost" aria-expanded={!!report} onClick={() => report ? setReport(undefined) : void load(1)}>
      {report ? <ChevronDown size={14} /> : <ChevronRight size={14} />}{t["gallery.failures"]}
    </Button>
    {report && <>
      <p className="text-caption text-tertiary">{t["gallery.reportHint"]}</p>
      <div className="flex items-center justify-center gap-2">
        <PageControls page={page} pages={report.pages} onChange={load} />
      </div>
      {report.rows.map(({ name, reason }, i) =>
        <ItemRow key={i} title={name} tooltip={name}
          meta={<DataIssueIndicator reason={reason} />} />)}
    </>}
  </>;
}
