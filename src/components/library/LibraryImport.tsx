import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Files, FolderOpen, Plus, Upload } from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useGalleryImport } from "../../lib/useGalleryTask";
import { libraryId } from "../../lib/api";
import type { LibraryImportPlan, LibraryImportRequest, LibraryImportResult } from "../../shared/models";
import Button from "../Button";
import Modal from "../Modal";
import ImportProgress from "../ImportProgress";
import { DropdownMenu } from "../DropdownMenu";
import GalleryTask from "../GalleryTask";
import { MenuRows, type MenuItem } from "../MenuRows";
import type { usePdfCollections } from "../pdf/usePdfCollections";
import type { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import type { useGalleryCollections } from "./useGalleryCollections";

type Mode = Exclude<LibraryImportRequest["mode"], "drop">;
export type ImportDestination = { id: string; name: string; parentName?: string };
type ImportSource = { path: string; name?: string };
type ImportAction = (mode: Mode) => void;

export function useImportItems() {
  const { t } = useT();
  return useCallback((choose: ImportAction): MenuItem[] => [
    { label: t["gallery.files"], icon: <Files size={14} />, onClick: () => choose("files") },
    { label: t["gallery.folder"], icon: <FolderOpen size={14} />, onClick: () => choose("folder") },
  ], [t]);
}

export function useImportMenuItem() {
  const items = useImportItems();
  return (label: string, choose: ImportAction): MenuItem => ({
    label, icon: <Upload size={14} />, children: items(choose),
  });
}

export function ImportMenu({ disabled, choose, toolbar = false, label }: {
  disabled: boolean; choose: ImportAction; toolbar?: boolean; label?: string;
}) {
  const { t } = useT();
  const text = label ?? t["gallery.import"];
  const items = useImportItems();
  const { anchor, open, close, toggle } = useMenuAnchor();
  useEffect(() => { if (disabled) close(); }, [disabled, close]);
  return <span className="inline-flex" ref={anchor}>
    {toolbar ? (
      <Button variant="ghost" size="icon-sm" disabled={disabled} title={text} aria-label={text}
        aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <Upload size={16} />
      </Button>
    ) : (
      <Button size="sm" disabled={disabled} aria-haspopup="menu" aria-expanded={open} onClick={toggle}>
        <Plus size={14} />{text}<ChevronDown size={13} />
      </Button>
    )}
    <DropdownMenu open={open} onClose={close} anchorRef={anchor} align="right" keyboard>
      <MenuRows items={items(choose)} onClose={close} />
    </DropdownMenu>
  </span>;
}

export function useMenuAnchor() {
  const anchor = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return { anchor, open, close, toggle: () => setOpen(value => !value) };
}

export function ImportTaskButton({ running, present }: { running: boolean; present: () => void }) {
  const { t } = useT();
  return <Button size="xs" onClick={present}>
    <FolderOpen size={14} />{t[running ? "gallery.showProgress" : "gallery.showResult"]}
  </Button>;
}

function useFileImport(kind: LibraryImportRequest["kind"], onImported?: (target?: ImportDestination) => Promise<void>) {
  const { t } = useT();
  const toast = useToast();
  const notes = kind === "note";
  const [plan, setPlan] = useState<LibraryImportPlan & { repoId: string; source: ImportSource; target?: ImportDestination }>();
  const [busy, setBusy] = useState(false);
  const [background, setBackground] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [result, setResult] = useState<LibraryImportResult | "error">();
  const pending = useRef(false);
  const prepare = async (source: ImportSource, mode: Mode | "drop", target?: ImportDestination, files?: File[]) => {
    if (pending.current || (plan && !result)) return;
    const repoId = libraryId(source.path);
    if (!repoId) return toast(t["sidebar.unavailable"], "error");
    pending.current = true;
    setPlan(undefined);
    setBusy(true);
    try {
      const picked = await window.desktop.prepareLibraryImport({ kind, repoId, mode, destination: target?.id }, files);
      if (!picked) return;
      if (!picked.count) return toast(t[notes ? "vault.importEmpty" : "pdf.importEmpty"]);
      setResult(undefined);
      setBackground(false);
      setProcessed(0);
      setPlan({ ...picked, repoId, source, target });
    } catch { toast(t["root.importError"], "error"); }
    finally { pending.current = false; setBusy(false); }
  };
  const consumed = useRef<string>(undefined);
  const close = () => {
    if (!plan) return;
    if (busy) return setBackground(true);
    if (consumed.current !== plan.token) void window.desktop.importLibraryFiles(plan.token, true).catch(() => {});
    setPlan(undefined);
  };
  const confirm = async () => {
    if (!plan || busy || consumed.current === plan.token) return;
    const { source, repoId, target, token } = plan;
    if (repoId !== libraryId(source.path)) {
      toast(t["sidebar.unavailable"], "error");
      return;
    }
    consumed.current = token;
    pending.current = true;
    setBusy(true);
    const unsubscribe = window.desktop.onLibraryImportProgress((job, count) => {
      if (job === token) setProcessed(count);
    });
    try {
      const outcome = await window.desktop.importLibraryFiles(token);
      setResult(outcome);
      if (outcome.paths.length) {
        window.dispatchEvent(new Event("library-files-imported"));
        void onImported?.(target).catch(() => toast(t["sidebar.scanFailed"], "error"));
      }
    } catch { setResult("error"); }
    finally { unsubscribe(); pending.current = false; setBusy(false); }
  };

  const all = t[notes ? "collections.allNotes" : "pdf.all"];
  const name = [plan?.source.name, plan?.target?.parentName, plan?.target?.name ?? all].filter(Boolean).join(" / ");
  const destination = t["gallery.destination"].replace("{name}", () => name);
  const message = () => {
    if (!plan) return;
    if (busy) return destination;
    if (!result) return t[notes ? "vault.importPlan" : "pdf.importPlan"].replace("{count}", String(plan.count));
    if (result === "error") return t["root.importError"];
    const { paths, unassigned } = result;
    const failed = plan.count - paths.length;
    if (result.indexPending) return t["catalog.importPending"].replace("{count}", String(paths.length))
      .replace("{skipped}", String(failed));
    if (unassigned.length) return t["catalog.unassigned"].replace("{count}", String(unassigned.length))
      .replace("{skipped}", String(failed)).replace("{all}", all);
    if (failed) return t[notes ? "vault.importPartial" : "pdf.importPartial"]
      .replace("{count}", String(paths.length)).replace("{failed}", String(failed));
    return t[notes ? "vault.imported" : "root.imported"].replace("{count}", String(paths.length));
  };
  const dialog = plan && (
    <Modal open={!background} size="md" icon={FolderOpen} title={t[notes ? "vault.importNotes" : "root.importPdfs"]}
      onClose={close} closeOnBackdrop={false} footer={busy || result
        ? <Button onClick={close}>{t[busy ? "gallery.background" : "common.close"]}</Button>
        : <>
          <Button variant="secondary" onClick={close}>{t["common.cancel"]}</Button>
          <Button onClick={() => void confirm()}>{t["gallery.start"]}</Button>
        </>}>
      <div className="space-y-4 text-control text-secondary">
        <ImportProgress headline={busy ? t[notes ? "vault.importing" : "pdf.importing"] : destination}
          progress={busy ? Math.min(99, Math.floor(100 * processed / plan.count)) : undefined} />
        <p>{message()}</p>
      </div>
    </Modal>
  );
  return { prepare, busy: busy || (!!plan && !result), background: background && !!plan, present: () => setBackground(false), dialog };
}

export function useLibraryImports(pdf: ReturnType<typeof usePdfDocuments>, cols: ReturnType<typeof usePdfCollections>,
  gallery: ReturnType<typeof useGalleryCollections>) {
  const notes = useFileImport("note");
  const pdfImport = useFileImport("pdf", async target => {
    await pdf.reload();
    if (target) cols.retry();
  });
  const prepare = (mode: Mode | "drop", target?: ImportDestination, files?: File[]) =>
    pdfImport.prepare({ path: pdf.repoPath }, mode, target, files);
  const task = useGalleryImport(gallery.session ?? "");
  const [destination, setDestination] = useState<ImportDestination>();
  const { setImporting } = gallery;
  useEffect(() => {
    setImporting(task.busy || (task.progress?.task === "import" && task.blocked));
  }, [task.busy, task.progress?.task, task.blocked, setImporting]);
  useEffect(() => { setDestination(undefined); }, [gallery.session]);
  const media = (mode: Mode | "drop", target?: ImportDestination, files?: File[]) => {
    if (task.blocked) return task.present();
    if (!gallery.session) return;
    setDestination(target);
    void task.execute({ op: mode }, files);
  };
  const dialogs = <>
    {notes.dialog}
    {pdfImport.dialog}
    {gallery.session && <GalleryTask task={task} collection={destination} />}
  </>;
  return { notes, pdf: { ...pdfImport, prepare }, media, task, dialogs };
}
