import { useWorkspace } from "../../lib/workspace/WorkspaceProvider";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DataIssueIndicator from "../DataIssueIndicator";
import { Eraser } from "lucide-react";
import { useT } from "../../i18n";
import { formatFileSize } from "../../lib/format";
import { normalizePath } from "../../lib/paths";
import type { AttachmentScanResult, AttachmentTrashResult } from "../../shared/models";
import type { VaultEntry } from "../../types";
import ConfirmDialog from "../ConfirmDialog";
import { StorageBar } from "./StorageBar";
import Button from "../Button";
import EmptyState from "../EmptyState";
import ItemRow from "../ItemRow";
import Modal from "../Modal";
import Spinner from "../Spinner";
import { LoadingSurface } from "../TideLoader";

interface Props {
  open: boolean;
  vaults: VaultEntry[];
  onClose: () => void;
  onTrashed: (result: AttachmentTrashResult) => void;
}

type Phase = "scanning" | "ready" | "error";

/**
 * Preview + confirm for the unreferenced-image cleanup. The scan runs on open;
 * deletion is a separate, re-verified main-process pass that moves files to the
 * OS trash, so this dialog never destroys anything irreversibly.
 */
export default function AttachmentCleanupModal({ open, vaults, onClose, onTrashed }: Props) {
  const { t } = useT();
  const { dirtyIds } = useWorkspace();
  const [phase, setPhase] = useState<Phase>("scanning");
  const [scan, setScan] = useState<AttachmentScanResult | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // A scan can outlive the dialog (close during the walk); late results are dropped.
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const runScan = useCallback(async () => {
    setPhase("scanning");
    setScan(null);
    setFailed(false);
    try {
      const result = await window.desktop.scanAttachmentOrphans();
      if (!aliveRef.current) return;
      setScan(result);
      setPhase("ready");
    } catch {
      if (aliveRef.current) setPhase("error");
    }
  }, []);

  useEffect(() => {
    if (open) { setScan(null); void runScan(); }
    else setConfirming(false);
  }, [open, runScan]);

  const vaultNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const vault of vaults) map.set(normalizePath(vault.path), vault.name);
    return map;
  }, [vaults]);

  const vaultName = (vaultPath: string): string =>
    vaultNames.get(normalizePath(vaultPath)) ?? vaultPath;

  const groups = useMemo(
    () => (scan ? scan.vaults.filter((vault) => vault.files.length > 0) : []),
    [scan],
  );
  const lockedCount = scan ? scan.vaults.filter((vault) => vault.skipped === "locked").length : 0;
  const unreadableCount = scan ? scan.vaults.filter((vault) => vault.skipped === "unreadable").length : 0;
  const recentCount = scan ? scan.vaults.reduce((sum, vault) => sum + vault.skippedRecent, 0) : 0;

  const confirm = useCallback(async () => {
    if (!scan?.canTrash || dirtyIds.size || busy || scan.totalFiles === 0) return;
    const paths = scan.vaults.flatMap((vault) => vault.files.map((file) => file.path));
    setBusy(true);
    setFailed(false);
    try {
      const result = await window.desktop.trashAttachmentOrphans(paths);
      onTrashed(result);
      onClose();
    } catch {
      await runScan();
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [scan, busy, onTrashed, onClose, dirtyIds, runScan]);

  const totals = scan?.usage?.reduce((sum, row) => ({
    bytes: sum.bytes + row.bytes, duplicates: sum.duplicates + row.duplicates,
    duplicateBytes: sum.duplicateBytes + row.duplicateBytes,
  }), { bytes: 0, duplicates: 0, duplicateBytes: 0 });

  const hasFiles = Boolean(scan && scan.totalFiles > 0);

  return (
    <>
      <Modal
        open={open}
        onClose={busy ? () => undefined : onClose}
        title={t["root.cleanup"]}
        icon={Eraser}
        size="lg"
        closeOnBackdrop={!busy}
        closeOnEscape={!busy}
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={busy} onClick={onClose}>
              {t["attachments.cancel"]}
            </Button>
            {scan?.canTrash && <Button
              variant="danger"
              size="sm"
              disabled={dirtyIds.size > 0 || !hasFiles || busy || phase !== "ready"}
              onClick={() => setConfirming(true)}
            >
              {busy && <Spinner size={14} />}
              {t["attachments.gcConfirm"].replace("{count}", String(scan?.totalFiles ?? 0))}
            </Button>}
          </>
        }
      >
        <LoadingSurface scene="dialog" className="min-h-40" label={t["attachments.gcScanning"]} pending={phase === "scanning"}>
          {phase === "error" && (
            <div className="flex flex-col items-center gap-3 py-8">
              <p className="text-body text-danger">{t["attachments.gcScanFailed"]}</p>
              <Button variant="secondary" size="sm" onClick={() => { void runScan(); }}>
                {t["attachments.gcRetry"]}
              </Button>
            </div>
          )}

          {phase === "ready" && scan?.usage && (
            <div className="mb-4 space-y-2">
              <p className="text-body text-secondary">{scan.canTrash ? t["attachments.gcHint"] : t["root.preview"]}</p>
              {totals && <p className="text-control text-secondary">
                {t["storage.duplicate"].replace("{size}", formatFileSize(totals.bytes))
                  .replace("{count}", String(totals.duplicates)).replace("{bytes}", formatFileSize(totals.duplicateBytes))}
              </p>}
              {scan.usage.map(row => (
                <ItemRow key={row.folder} multiline title={<span className="block break-all">
                  {row.folder}
                  <span className="block text-caption text-muted">{t["root.usage"].replace("{files}", String(row.files))
                    .replace("{refs}", String(row.referenced)).replace("{drafts}", String(row.drafts))
                    .replace("{duplicates}", String(row.duplicates)).replace("{skipped}", String(row.skipped))}</span>
                  <StorageBar bytes={row.bytes} total={totals?.bytes ?? 0} />
                </span>}
                  trailing={<span className="text-caption text-muted">{formatFileSize(row.bytes)}</span>}
                />
              ))}
              {unreadableCount > 0 && <p className="text-caption text-muted">
                {t["attachments.gcSkippedUnreadable"].replace("{count}", String(unreadableCount))}
              </p>}
            </div>
          )}

          {phase === "ready" && scan && !hasFiles && !scan.usage && (
            <EmptyState size="card" text={t["attachments.gcEmpty"]} />
          )}

          {phase === "ready" && scan && hasFiles && (
            <div className="space-y-4">
              <p className="text-body text-secondary">
                {t["attachments.gcSummary"]
                  .replace("{count}", String(scan.totalFiles))
                  .replace("{size}", formatFileSize(scan.totalBytes))}
              </p>

              {groups.map((vault) => (
                <div key={vault.vaultPath} className="space-y-1">
                  <p className="px-2 text-caption text-muted">
                    {vaultName(vault.vaultPath)}
                    {" · "}
                    {t["attachments.gcNoteCount"].replace("{count}", String(vault.noteCount))}
                  </p>
                  {vault.files.map((file) => (
                    <ItemRow
                      key={file.path}
                      meta={<DataIssueIndicator reason="unreferenced" />}
                      title={file.name}
                      tooltip={file.relPath}
                      trailing={
                        <span className="flex-shrink-0 text-caption tabular-nums text-muted">
                          {formatFileSize(file.size)}
                        </span>
                      }
                    />
                  ))}
                </div>
              ))}

              <div className="space-y-1 px-2">
                {recentCount > 0 && (
                  <p className="text-caption text-faint">
                    {t["attachments.gcSkippedRecent"].replace("{count}", String(recentCount))}
                  </p>
                )}
                {lockedCount > 0 && (
                  <p className="text-caption text-faint">
                    {t["attachments.gcSkippedLocked"].replace("{count}", String(lockedCount))}
                  </p>
                )}
                {unreadableCount > 0 && (
                  <p className="text-caption text-faint">
                    {t["attachments.gcSkippedUnreadable"].replace("{count}", String(unreadableCount))}
                  </p>
                )}
                {!scan.usage && <p className="text-caption text-faint">{t["attachments.gcHint"]}</p>}
                {failed && <p className="text-caption text-danger">{t["attachments.gcFailed"]}</p>}
              </div>
            </div>
          )}
        </LoadingSurface>
      </Modal>
      <ConfirmDialog
        open={open && confirming && !dirtyIds.size}
        title={t["root.cleanup"]}
        message={t["attachments.gcVerify"].replace("{count}", String(scan?.totalFiles ?? 0))}
        confirmLabel={t["attachments.gcConfirm"].replace("{count}", String(scan?.totalFiles ?? 0))}
        onConfirm={confirm}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}
