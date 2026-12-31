import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FolderOpen, RefreshCw } from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { useSettings } from "../../lib/settings";
import { isPdfScanSuperseded, pdfRoot } from "../../lib/api";
import type { AppSettings } from "../../shared/settings";
import Button from "../Button";
import Spinner from "../Spinner";
import Badge from "../Badge";
import { SectionHeader, Select, SettingRow, Slider } from "./controls";

export function PdfSectionSettings() {
  const { t } = useT();
  const showToast = useToast();
  const [count, setCount] = useState<number | null>(null);
  const [scanning, setScanning] = useState(false);
  const repoPath = pdfRoot;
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

  const handleOpen = async () => {
    if (!repoPath) return;
    try {
      await window.desktop.openPdfRepo();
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
      if (!result.complete) { showToast(t["maintenance.partial"], "error"); return; }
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

  const status = !repoPath
    ? t["settings.folderUnavailable"]
    : scanning
      ? t["settings.pdfScanning"]
      : count !== null
        ? t["settings.pdfIndexed"].replace("{count}", String(count))
        : undefined;

  return (
    <section id="settings-pdf" className="mt-10 scroll-mt-8 space-y-3">
      <SectionHeader
        title={t["library.pdfLibrary"]}
        count={<Badge variant="outline" className="font-mono">PDFs</Badge>}
        description={status}
        actions={(
          <>
            <Button variant="ghost" size="icon-xs" onClick={() => { void handleOpen(); }}
              disabled={!repoPath} title={t["settings.folderOpen"]} aria-label={t["settings.folderOpen"]}>
              <FolderOpen size={14} />
            </Button>
            <Button variant="ghost" size="icon-xs" onClick={() => { void handleRescan(); }}
              disabled={!repoPath || scanning} aria-busy={scanning}
              title={scanning ? t["settings.pdfScanning"] : t["settings.pdfRescan"]}
              aria-label={scanning ? t["settings.pdfScanning"] : t["settings.pdfRescan"]}>
              {scanning ? <Spinner size={14} /> : <RefreshCw size={14} />}
            </Button>
          </>
        )}
      />
      <PdfPreferences />
    </section>
  );
}

function PdfPreferences() {
  const { t } = useT();
  const { values, set } = useSettings();
  return (
    <>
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
      <SettingRow label={t["settings.pdfDefaultZoom"]} description={t["settings.pdfDefaultZoomDesc"]}>
        <Slider
          ariaLabel={t["settings.pdfDefaultZoom"]}
          value={values.pdf_default_zoom}
          min={10}
          max={200}
          step={10}
          format={(v) => `${v}%`}
          onChange={(v) => set("pdf_default_zoom", v)}
        />
      </SettingRow>
    </>
  );
}
