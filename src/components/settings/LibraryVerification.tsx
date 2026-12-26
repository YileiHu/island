import { Check, CircleCheck, Clock3, ShieldCheck } from "lucide-react";
import { useContext, useMemo, useState } from "react";
import { useT } from "../../i18n";
import { formatFileSize } from "../../lib/format";
import { librarySourceIcon, type LibrarySourceKind } from "../../lib/librarySources";
import { checkCancelled, lastCheck, LibraryMaintenance, stopLibraryCheck, useLibraryChecks, verifyLibrary } from "../../lib/libraryVerification";
import { normalizePath, pathLeafName } from "../../lib/paths";
import { useToast } from "../../lib/toast";
import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import type { VerificationSummary } from "../../shared/models";
import Button from "../Button";
import ImportProgress from "../ImportProgress";
import Modal from "../Modal";
import SegmentedToggle from "../SegmentedToggle";
import SelectButton from "../SelectButton";
import { SkeletonRows } from "../Skeleton";
import { SettingBlock, SettingRow } from "./controls";
import type { useGallerySettings } from "./GallerySettings";

const kinds = ["note", "pdf", "canvas", "gallery"] as const;
const rules = {
  note: ["integrity.read", "integrity.note", "integrity.nullBytes"],
  pdf: ["integrity.read", "integrity.pdf", "integrity.pages"],
  canvas: ["integrity.read", "integrity.canvas", "integrity.version"],
  gallery: ["integrity.original", "integrity.size", "gallery.verifyHint"],
} as const;

function CheckSummary({ last }: { last?: VerificationSummary }) {
  const { t, lang } = useT();
  if (!last) return <p className="py-3 text-center text-control text-tertiary">{t["gallery.neverChecked"]}</p>;
  const values = [last.total, last.total - last.failed, last.failed];
  return <>
    <dl className="grid grid-cols-3 gap-2 text-center">
      {(["integrity.total", "integrity.normal", "integrity.issues"] as const).map((key, index) =>
        <div key={key} className="flex flex-col-reverse gap-1">
          <dt className="text-caption text-tertiary">{t[key]}</dt>
          <dd className={`text-section font-semibold tabular-nums ${index === 2 && last.failed ? "text-danger" : "text-primary"}`}>
            {values[index].toLocaleString(lang)}
          </dd>
        </div>)}
    </dl>
    <p className="mt-3 flex items-center justify-center gap-1 text-caption text-tertiary">
      {!last.failed && <CircleCheck size={14} className="text-success" />}
      {t["gallery.lastCheck"].replace("{time}", new Date(last.completedAt).toLocaleString(lang))}
    </p>
  </>;
}

export default function LibraryVerification({ gallery, vaultNames }: {
  gallery: ReturnType<typeof useGallerySettings>; vaultNames: ReadonlyMap<string, string>;
}) {
  const { t } = useT();
  const toast = useToast();
  const { showModule } = useWorkspace();
  const catalog = useContext(LibraryMaintenance)!;
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<LibrarySourceKind>("note");
  const [vault, setVault] = useState("");
  const checks = useLibraryChecks();
  const notes = catalog.sources.filter(item => item.kind === "note");
  const source = kind === "note" ? notes.find(item => item.repoId === vault) ?? notes[0]
    : catalog.sources.find(item => item.kind === kind);
  const check = source && checks.get(source.repoId);
  const stored = useMemo(() => source && lastCheck(source), [source?.datasetId, source?.repoId, check?.last]);
  const media = kind === "gallery";
  const { state, task } = gallery;
  const current = task.progress?.task === "verify" ? task.progress : undefined;
  const mediaRunning = current?.phase === "verifying";
  const busy = (id: string) => ["running", "stopping"].includes(checks.get(id)?.phase ?? "");
  const active = (key: LibrarySourceKind) => key === "gallery" ? mediaRunning
    : catalog.sources.some(item => item.kind === key && busy(item.repoId));
  const running = media ? mediaRunning : !!source && busy(source.repoId);
  const stopped = media ? current?.phase === "cancelled" : check?.phase === "cancelled";
  const last = media ? state?.lastVerification : check?.last ?? stored;
  const progress = media ? current : check?.progress;
  const fraction = media ? current?.verificationFraction : check?.progress?.fraction;
  const percent = fraction == null ? null : Math.min(99, Math.floor(100 * (kind === "pdf"
    ? (Number(!!check?.parsing) + fraction) / 2 : fraction)));
  const count = catalog.sources.reduce((sum, item) => sum + item.issues, state?.issueCount ?? 0);
  const labels = { note: t["storage.notes"], pdf: t["library.pdfLibrary"], canvas: t["canvas.section"], gallery: t["gallery.library"] };
  const loading = media ? !state : !catalog.loaded;
  const unavailable = media ? !state?.session : !source || catalog.summaryFailed;
  const close = () => setOpen(false);
  const start = () => {
    if (media) void task.execute({ op: "verify" });
    else if (source) void verifyLibrary(source.repoId).catch(error => {
      if (!checkCancelled(error)) toast(t["maintenance.partial"], "error");
    });
  };
  const stop = () => {
    if (media && current) void task.execute({ op: "cancel", job: current.job });
    else if (source) stopLibraryCheck(source.repoId);
  };
  const scopeName = (root: string) => vaultNames.get(normalizePath(root)) || pathLeafName(root);
  return <>
    <div id="settings-integrity" className="scroll-mt-8">
      <SettingRow label={t["integrity.title"]} description={t["integrity.hint"]}>
        <Button variant="soft" size="sm" onClick={() => {
          const ongoing = kinds.find(active);
          if (ongoing) {
            setKind(ongoing);
            if (ongoing === "note") setVault(notes.find(item => busy(item.repoId))!.repoId);
          } else if (!notes.length && kind === "note") setKind("pdf");
          setOpen(true);
        }}>{t["integrity.choose"]}</Button>
      </SettingRow>
    </div>
    <Modal open={open} onClose={close} title={t["integrity.title"]} icon={ShieldCheck} size="lg"
      footer={<>
        {count > 0 && <Button size="sm" variant="ghost" className="mr-auto" onClick={() => {
          close();
          showModule("library", catalog.openIssues);
        }}>{t["gallery.viewIssues"].replace("{count}", String(count))}</Button>}
        {running ? <>
          <Button size="sm" variant="secondary" disabled={!media && check?.phase === "stopping"} onClick={stop}>
            {t[!media && check?.phase === "stopping" ? "integrity.stopping" : "gallery.stopCheck"]}
          </Button>
          <Button size="sm" onClick={close}>{t["gallery.background"]}</Button>
        </> : <>
          <Button size="sm" variant="secondary" onClick={close}>{t["common.cancel"]}</Button>
          {media && state && !state.session ? <Button size="sm" onClick={() => {
            close();
            document.getElementById("settings-gallery")?.scrollIntoView({ block: "center" });
          }}>{t["gallery.connection"]}</Button> : !media && catalog.summaryFailed
            ? <Button size="sm" onClick={catalog.reload}>{t["maintenance.recheck"]}</Button>
            : <Button size="sm" onClick={start} disabled={loading || unavailable || (media ? gallery.blocked : source?.refreshing)}>
              {t["gallery.checkFiles"]}
            </Button>}
        </>}
      </>}>
      <div className="space-y-3">
        <SegmentedToggle<LibrarySourceKind> stretch value={kind} onChange={setKind}
          options={kinds.map(key => ({ value: key, label: labels[key], icon: active(key) ? Clock3 : librarySourceIcon(key),
            title: active(key) ? labels[key] + " · " + t["maintenance.checking"] : labels[key] }))} />
        {loading ? <SkeletonRows count={3} /> : unavailable ?
          <p className="py-8 text-center text-body text-secondary">{t[media ? "gallery.none" : catalog.summaryFailed
            ? "catalog.summaryFailed" : kind === "note" ? "library.emptyVaultsTitle" : "catalog.sourceOffline"]}</p> : <>
          {kind === "note" && notes.length > 1 && <SettingBlock label={t["integrity.scope"]}>
            <SelectButton className="w-full" ariaLabel={t["integrity.scope"]} value={source!.repoId} onChange={setVault}
              options={notes.map(item => ({ value: item.repoId, title: item.root,
                label: scopeName(item.root) + (busy(item.repoId) ? " · " + t["maintenance.checking"] : "") }))} />
          </SettingBlock>}
          <SettingBlock label={t["integrity.rules"]}>
            <ul className="space-y-2 text-control text-secondary">
              {rules[kind].map(key => <li key={key} className="flex items-start gap-2">
                <Check size={15} className="mt-0.5 shrink-0 text-tertiary" aria-hidden />{t[key]}
              </li>)}
            </ul>
          </SettingBlock>
          <div className="field-inset rounded-card border p-4 text-control text-secondary" role="status">
            {running ? <>
              <ImportProgress headline={t[media ? "gallery.phase.verifying" : check?.parsing ? "integrity.parsing" : "integrity.reading"]}
                progress={percent} />
              {progress && <p className="mt-2 tabular-nums">{t["gallery.verified"]
                .replace("{processed}", String(progress.processed)).replace("{total}", String(progress.total))
                .replace("{failed}", String(progress.failed))}</p>}
              {media && current && <p className="mt-1 text-caption text-tertiary">{t["gallery.readBytes"]
                .replace("{read}", formatFileSize(current.verifiedBytes ?? 0)).replace("{size}", formatFileSize(current.bytes))}</p>}
            </> : <CheckSummary last={last} />}
          </div>
          {stopped && <p className="text-control text-secondary">{t["integrity.cancelled"]}</p>}
          {media && task.progress?.task === "import" && task.blocked && <p className="text-control text-secondary">{t["gallery.waitImport"]}</p>}
          {!media && !running && (check?.phase === "failed" || source?.state === "incomplete" || source?.state === "offline") &&
            <p role="alert" className="text-control text-danger">{t["maintenance.partial"]}</p>}
          {(media ? state?.healthSaveFailed : check?.saveFailed) &&
            <p role="alert" className="text-control text-danger">{t["gallery.healthSaveFailed"]}</p>}
        </>}
      </div>
    </Modal>
  </>;
}
