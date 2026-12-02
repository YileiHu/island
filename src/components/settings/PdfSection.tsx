import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FolderOpen, RefreshCw } from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useSettings } from "../../lib/settings";
import { isPdfScanSuperseded } from "../../lib/api";
import type { AppSettings } from "../../shared/settings";
import Button from "../Button";
import { FolderPathField, Select, SettingBlock, SettingRow, Slider } from "./controls";

export default function PdfSection() {
  const { t } = useT();
  const showToast = useToast();
  const { values, set } = useSettings();
  const [count, setCount] = useState<number | null>(null);
  const [scanning, setScanning] = useState(false);
  const repoPath = values.pdf_repo_path;
  const repoRevision = useRef(0);
  useLayoutEffect(() => () => { repoRevision.current++; }, [repoPath]);

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      window.desktop.getPdfState()
        .then((state) => { if (!cancelled) setCount(state.count); })
        .catch(() => { /* ignore */ });
    };
    refresh();
    const off = window.desktop.onPdfUpdated(refresh);
    return () => {
      cancelled = true;
      off();
    };
  }, []);

  const handleChoose = async () => {
    const dir = await window.desktop.choosePdfRepo();
    if (!dir) return;
    if (dir !== repoPath) repoRevision.current++;
    set("pdf_repo_path", dir);
  };

  const handleOpen = async () => {
    if (!repoPath) return;
    try {
      await window.desktop.openPdfRepo(repoPath);
    } catch {
      showToast(t["pdf.openRepoFailed"], "error");
    }
  };

  const handleRescan = async () => {
    if (!repoPath || scanning) return;
    const revision = repoRevision.current;
    setScanning(true);
    try {
      const result = await window.desktop.rescanPdfs();
      if (revision !== repoRevision.current) return;
      showToast(
        t["settings.pdfScanResult"]
          .replace("{total}", String(result.total))
          .replace("{changed}", String(result.changed)),
      );
    } catch (error) {
      if (revision === repoRevision.current && !isPdfScanSuperseded(error)) {
        showToast(t["pdf.rescanFailed"], "error");
      }
    } finally {
      setScanning(false);
    }
  };

  return (
    <section>
      <SettingBlock label={t["settings.pdfRepo"]} description={t["settings.pdfRepoDesc"]}>
        <FolderPathField
          value={repoPath}
          placeholder={t["settings.folderNotSelected"]}
          chooseLabel={repoPath ? t["settings.folderChange"] : t["settings.folderChoose"]}
          onChoose={() => { void handleChoose(); }}
          status={scanning
            ? t["settings.pdfScanning"]
            : count !== null
              ? t["settings.pdfIndexed"].replace("{count}", String(count))
              : undefined}
          actions={(
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={handleOpen}
                disabled={!repoPath}
                title={t["settings.folderOpen"]}
                aria-label={t["settings.folderOpen"]}
              >
                <FolderOpen size={14} />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => { void handleRescan(); }}
                disabled={!repoPath || scanning}
                title={scanning ? t["settings.pdfScanning"] : t["settings.pdfRescan"]}
                aria-label={scanning ? t["settings.pdfScanning"] : t["settings.pdfRescan"]}
              >
                <RefreshCw size={14} className={scanning ? "animate-spin" : ""} />
              </Button>
            </>
          )}
        />
      </SettingBlock>

      <div className="mt-3">
        <SettingRow label={t["settings.pdfDefaultSort"]} description={t["settings.pdfDefaultSortDesc"]}>
          <Select
            value={values.pdf_default_sort}
            options={[
              { value: "title", label: t["pdf.sortTitle"] },
              { value: "added", label: t["pdf.sortAdded"] },
              { value: "modified", label: t["pdf.sortModified"] },
              { value: "pages", label: t["pdf.sortPages"] },
            ]}
            onChange={(v) => set("pdf_default_sort", v as AppSettings["pdf_default_sort"])}
          />
        </SettingRow>
      </div>

      <div className="mt-3">
        <SettingRow label={t["settings.pdfDefaultZoom"]} description={t["settings.pdfDefaultZoomDesc"]}>
          <Slider
            value={values.pdf_default_zoom}
            min={10}
            max={200}
            step={10}
            format={(v) => `${v}%`}
            onChange={(v) => set("pdf_default_zoom", v)}
          />
        </SettingRow>
      </div>
    </section>
  );
}
