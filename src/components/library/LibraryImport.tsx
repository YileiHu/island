import { type DragEvent, useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Files, FolderOpen, Plus, Upload } from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useGalleryImport } from "../../lib/useGalleryTask";
import type { PdfImportPlan } from "../../shared/models";
import Button from "../Button";
import Modal from "../Modal";
import ImportProgress from "../ImportProgress";
import { DropdownMenu } from "../DropdownMenu";
import GalleryTask from "../GalleryTask";
import { MenuRows, type MenuItem } from "../MenuRows";
import type { usePdfCollections } from "../pdf/usePdfCollections";
import type { usePdfDocuments } from "../pdf/PdfDocumentsProvider";
import type { useGalleryCollections } from "./useGalleryCollections";

type Mode = "files" | "folder";
type Destination = { id: string; name: string };
type ImportAction = (mode: Mode) => void;

export function useImportItems() {
  const { t } = useT();
  return useCallback((choose: ImportAction): MenuItem[] => [
    { label: t["gallery.files"], icon: <Files size={14} />, onClick: () => choose("files") },
    { label: t["gallery.folder"], icon: <FolderOpen size={14} />, onClick: () => choose("folder") },
  ], [t]);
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

export function libraryFileDrop(blocked: boolean, receive: (files: File[]) => void) {
  return {
    onDragOver(event: DragEvent) {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = blocked ? "none" : "copy";
    },
    onDrop(event: DragEvent) {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      event.stopPropagation();
      if (!blocked) receive(Array.from(event.dataTransfer.files));
    },
  };
}

export function ImportTaskButton({ running, present }: { running: boolean; present: () => void }) {
  const { t } = useT();
  return <Button size="xs" onClick={present}>
    <FolderOpen size={14} />{t[running ? "gallery.showProgress" : "gallery.showResult"]}
  </Button>;
}

export function useLibraryImports(pdf: ReturnType<typeof usePdfDocuments>, cols: ReturnType<typeof usePdfCollections>,
  gallery: ReturnType<typeof useGalleryCollections>) {
  const { t } = useT();
  const toast = useToast();
  const [plan, setPlan] = useState<PdfImportPlan & { repo: string; target?: Destination }>();
  const [busy, setBusy] = useState(false);
  const latest = useRef({ pdf, cols });
  latest.current = { pdf, cols };
  const [background, setBackground] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [result, setResult] = useState("");
  const prepare = async (mode: Mode | "drop", target?: Destination, files?: File[]) => {
    if (busy || (plan && !result)) return;
    setPlan(undefined);
    setBusy(true);
    try {
      const picked = await window.desktop.preparePdfImport(mode, files,target?.id);
      if (!picked) return;
      if (!picked.count) return toast(t["pdf.importEmpty"]);
      setResult("");
      setBackground(false);
      setProcessed(0);
      setPlan({ ...picked, repo: pdf.repoPath, target });
    } catch { toast(t["root.importError"], "error"); }
    finally { setBusy(false); }
  };
  const consumed = useRef<string>(undefined);
  const close = () => {
    if (!plan) return;
    if (busy) return setBackground(true);
    if (consumed.current !== plan.token) void window.desktop.importManagedPdfs(plan.token, true).catch(() => {});
    setPlan(undefined);
  };
  const confirm = async () => {
    if (!plan || busy || consumed.current === plan.token) return;
    const { repo, target, token } = plan;
    if (repo !== pdf.repoPath) {
      toast(t["sidebar.unavailable"], "error");
      return;
    }
    consumed.current = token;
    setBusy(true);
    const unsubscribe = window.desktop.onPdfImportProgress((job, count) => {
      if (job === token) setProcessed(count);
    });
    try {
      const {paths,unassigned} = await window.desktop.importManagedPdfs(token);
      if (!paths.length) return setResult(t["root.importError"]);
      await pdf.reload();
      if (target) cols.retry();
      if(unassigned.length)setResult(t["catalog.unassigned"].replace("{count}",String(unassigned.length)).replace("{skipped}",String(plan.count-paths.length)));
      else if (paths.length !== plan.count) {
        setResult(t["pdf.importPartial"].replace("{count}", String(paths.length))
          .replace("{failed}", String(plan.count - paths.length)));
      } else setResult(t["root.imported"].replace("{count}", String(paths.length)));
      window.dispatchEvent(new Event("managed-pdfs-imported"));
    } catch { setResult(t["root.importError"]); }
    finally { unsubscribe(); setBusy(false); }
  };

  const task = useGalleryImport(gallery.session ?? "");
  const [destination, setDestination] = useState<Destination>();
  const { setImporting } = gallery;
  useEffect(() => {
    setImporting(task.busy || (task.progress?.task === "import" && task.blocked));
  }, [task.busy, task.progress?.task, task.blocked, setImporting]);
  useEffect(() => { setDestination(undefined); }, [gallery.session]);
  const media = (mode: Mode | "drop", target?: Destination, files?: File[]) => {
    if (task.blocked) return task.present();
    if (!gallery.session) return;
    setDestination(target);
    void task.execute({ op: mode }, files);
  };
  const dialogs = <>
    {plan && <Modal open={!background} size="md" icon={FolderOpen} title={t["root.importPdfs"]}
      onClose={close} closeOnBackdrop={false} footer={busy || result
        ? <Button onClick={close}>{t[busy ? "gallery.background" : "common.close"]}</Button>
        : <>
          <Button variant="secondary" onClick={close}>{t["common.cancel"]}</Button>
          <Button onClick={() => void confirm()}>{t["gallery.start"]}</Button>
        </>}>
      <div className="space-y-4 text-control text-secondary">
        <ImportProgress headline={busy ? t["pdf.importing"] : t["gallery.destination"].replace("{name}", () => plan.target?.name ?? t["pdf.all"])}
          progress={busy ? Math.min(99, Math.floor(100 * processed / plan.count)) : undefined} />
        <p>{result || t["pdf.importPlan"].replace("{count}", String(plan.count)).replace("{name}", () => plan.target?.name ?? t["pdf.all"])}</p>
      </div>
    </Modal>}
    {gallery.session && <GalleryTask task={task} collection={destination} />}
  </>;
  return { prepare, busy: busy || (!!plan && !result), background: background && !!plan, present: () => setBackground(false), media, task, dialogs };
}
